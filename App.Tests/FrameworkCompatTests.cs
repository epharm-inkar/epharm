using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using CustomerDisplay.Services.Compat;
using Xunit;

namespace CustomerDisplay.Core.Tests;

/// <summary>The Windows 7 build (.NET Framework 4.8) uses these instead of .NET 5+ APIs; here they are compared
/// with the platform's own behaviour.</summary>
public sealed class FrameworkCompatTests
{
    [Theory]
    [InlineData("a; b ,,c ;", new[] { "a", "b", "c" })]
    [InlineData("  ;  , ", new string[0])]
    [InlineData("https://x/api", new[] { "https://x/api" })]
    public void SplitTrimmedMatchesTrimEntries(string value, string[] expected)
    {
        var separators = new[] { ';', ',' };
        Assert.Equal(expected, FrameworkCompat.SplitTrimmed(value, separators));
        Assert.Equal(value.Split(separators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            FrameworkCompat.SplitTrimmed(value, separators));
    }

    [Fact]
    public void P256VerificationAgreesWithThePlatformOnManySignatures()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var spki = key.ExportSubjectPublicKeyInfo();
        for (var i = 0; i < 200; i++)
        {
            var data = Encoding.UTF8.GetBytes("epharm-posm-update-v1\nwindows\n1.0." + i);
            var der = key.SignData(data, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
            Assert.True(P256Signature.Verify(spki, data, der));
            Assert.Equal(key.SignData(data, HashAlgorithmName.SHA256).Length, P256Signature.DerToP1363(der)!.Length);
            var tampered = data.ToArray(); tampered[^1] ^= 1;
            Assert.False(P256Signature.Verify(spki, tampered, der));
        }
    }

    [Fact]
    public void AnotherKeyCurveOrMalformedSignatureIsNeverVerified()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var other = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var p384 = ECDsa.Create(ECCurve.NamedCurves.nistP384);
        var data = Encoding.UTF8.GetBytes("manifest");
        var der = key.SignData(data, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        Assert.False(P256Signature.Verify(other.ExportSubjectPublicKeyInfo(), data, der));
        Assert.False(P256Signature.Verify(p384.ExportSubjectPublicKeyInfo(), data, der));
        Assert.False(P256Signature.Verify(key.ExportSubjectPublicKeyInfo(), data, key.SignData(data, HashAlgorithmName.SHA256)));
        Assert.False(P256Signature.Verify(key.ExportSubjectPublicKeyInfo(), data, der.Concat(new byte[] { 0 }).ToArray()));
        Assert.False(P256Signature.Verify(key.ExportSubjectPublicKeyInfo(), data, Array.Empty<byte>()));
        var offCurve = key.ExportSubjectPublicKeyInfo(); offCurve[^1] ^= 1; // Y no longer on the curve
        Assert.False(P256Signature.Verify(offCurve, data, der));
        var truncated = key.ExportSubjectPublicKeyInfo()[..^1];
        Assert.False(P256Signature.Verify(truncated, data, der));
    }

    [Theory]
    [InlineData("300702010102010100")]  // a byte after s inside the SEQUENCE
    [InlineData("3006020180020101")]    // negative r
    [InlineData("300702020001020101")]  // r with a needless leading zero
    [InlineData("3006020101030101")]    // s is not an INTEGER
    public void NonCanonicalDerIsRejected(string hex)
    {
        Assert.Null(P256Signature.DerToP1363(Convert.FromHexString(hex.Replace(" ", ""))));
    }

    [Fact]
    public void ShortIntegersArePaddedOnTheLeft()
    {
        var p1363 = P256Signature.DerToP1363(Convert.FromHexString("3006020101020102"))!;
        Assert.Equal(64, p1363.Length);
        Assert.Equal(1, p1363[31]);
        Assert.Equal(2, p1363[63]);
        Assert.True(p1363.Take(31).All(b => b == 0));
    }
}
