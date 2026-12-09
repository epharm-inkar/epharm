# POSM for Windows 7 (.NET Framework 4.8)

Added 09.12.2026. The regular till (`App/`) runs on .NET 10, which needs Windows 10 1607 or newer. Some pharmacy
computers still run Windows 7 SP1 (known: pharmacy 503, Ust-Kamenogorsk, AnyDesk 1151694796).

## What exists
- `App.Win7/CustomerDisplay.Win7.csproj`: the same sources as `App/`, built for `net48`, x86 (runs on 32- and 64-bit
  Windows 7). The version is read from `App/CustomerDisplay.csproj`. Missing .NET 5+ APIs come from source-only
  polyfills (PolySharp, Polyfill) and from `App/Services/Compat/` (`FrameworkCompat`, `P256Signature`); code that
  cannot exist on .NET Framework is under `#if NETFRAMEWORK`. The .NET 10 build is unchanged by these branches.
- `App.Win7.Tests`: runs on the real .NET Framework 4.8 and verifies the production 1.0.107 manifest signature with
  the pinned key, rejects every changed field, a foreign or off-curve key; split and junction helpers.
- CI (`posm / Windows production build`): Windows 7 tests, a build, artifact `epharm-posm-win7-<sha>` (full folder:
  exe, libraries, libvlc).
- Updates: the Windows 7 build asks the server for platform `win7-x86` and accepts only manifests signed for it. A
  regular `win-x64` package (five .NET 10 files) is never applied to it.

## Before the first Windows 7 till
1. **TLS (done 09.12.2026).** Windows 7 Schannel has no ECDHE-RSA AES-GCM suite. The public address (INKAR ingress,
   2.133.92.203) already offered `ECDHE-RSA-AES128-SHA`; the direct Caddy on 10.10.1.76 offered only AES-GCM, so
   `TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA` and `_256_CBC_SHA` were added to its `tls` block (owner's choice over an
   ECDSA certificate or Windows 10). Check both paths with
   `openssl s_client -connect <host>:443 -servername epharm.inkar.kz -tls1_2 -cipher ECDHE-RSA-AES128-SHA`.
2. **.NET Framework 4.8** on the computer (Windows 7 SP1 ships 3.5; 4.8 is a separate Microsoft installer).
3. **Install.** The regular kit script needs PowerShell 5 (`Invoke-WebRequest`, `Expand-Archive`); Windows 7 has
   PowerShell 2 unless WMF 5.1 is installed. A Windows 7 kit (folder copy + scheduled task) is still to be written.
4. **Release:** sign the zip as usual (`sign_posm_release.py`) with platform `win7-x86`, register with that platform,
   pilot on the one till first.
