using System;
using System.Security.Cryptography;

namespace CustomerDisplay.Services.Compat;

/// <summary>
/// ECDSA P-256 / SHA-256 verification of the update manifest for .NET Framework 4.8, which has neither
/// ImportSubjectPublicKeyInfo nor DER signatures. Strict: only the uncompressed P-256 SubjectPublicKeyInfo and a
/// minimal DER SEQUENCE of two INTEGERs are accepted; anything else is "not verified". Compiled on .NET 10 too, so
/// the tests compare it with the platform's own verification.
/// </summary>
internal static class P256Signature
{
    private const int FieldBytes = 32;

    // SEQUENCE { SEQUENCE { id-ecPublicKey, prime256v1 }, BIT STRING (0 unused bits) } followed by 04 || X || Y.
    private static readonly byte[] SpkiPrefix =
    {
        0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01, 0x06, 0x08, 0x2A,
        0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04,
    };

    public static bool TryReadPublicKey(byte[] spki, out ECParameters parameters)
    {
        parameters = default;
        if (spki.Length != SpkiPrefix.Length + 2 * FieldBytes) return false;
        for (var i = 0; i < SpkiPrefix.Length; i++)
            if (spki[i] != SpkiPrefix[i]) return false;
        var x = new byte[FieldBytes];
        var y = new byte[FieldBytes];
        Buffer.BlockCopy(spki, SpkiPrefix.Length, x, 0, FieldBytes);
        Buffer.BlockCopy(spki, SpkiPrefix.Length + FieldBytes, y, 0, FieldBytes);
        parameters = new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = x, Y = y } };
        return true;
    }

    /// <summary>DER SEQUENCE { INTEGER r, INTEGER s } to the fixed r || s form (IEEE P1363), or null.</summary>
    public static byte[]? DerToP1363(byte[] der)
    {
        if (der.Length < 8 || der.Length > 2 + 2 * (2 + FieldBytes + 1) || der[0] != 0x30 || der[1] != der.Length - 2)
            return null;
        var result = new byte[2 * FieldBytes];
        var offset = 2;
        for (var part = 0; part < 2; part++)
        {
            if (offset + 2 > der.Length || der[offset] != 0x02) return null;
            var length = der[offset + 1];
            offset += 2;
            if (length < 1 || length > FieldBytes + 1 || offset + length > der.Length) return null;
            var start = offset;
            var count = length;
            if (der[start] >= 0x80) return null; // negative INTEGER
            if (count > 1 && der[start] == 0x00)
            {
                if (der[start + 1] < 0x80) return null; // non-minimal leading zero
                start++; count--;
            }
            if (count > FieldBytes) return null;
            Buffer.BlockCopy(der, start, result, part * FieldBytes + FieldBytes - count, count);
            offset += length;
        }
        return offset == der.Length ? result : null;
    }

    public static bool Verify(byte[] spki, byte[] data, byte[] derSignature)
    {
        if (!TryReadPublicKey(spki, out var parameters)) return false;
        var signature = DerToP1363(derSignature);
        if (signature == null) return false;
        try
        {
            using var verifier = ECDsa.Create(parameters);
            return verifier.VerifyData(data, signature, HashAlgorithmName.SHA256);
        }
        // A point that is not on the curve: .NET Framework throws PlatformNotSupportedException, not
        // CryptographicException. Either way the manifest is simply not verified.
        catch (CryptographicException) { return false; }
        catch (PlatformNotSupportedException) { return false; }
    }
}
