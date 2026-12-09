using System;
using System.Diagnostics;
using System.IO;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;
using CustomerDisplay.Services.Compat;
using Xunit;

namespace CustomerDisplay.Win7.Tests;

public sealed class Win7CompatTests
{
    // Public key pinned in every till (SHA-256 of the SPKI 8a0f475b...) and the production 1.0.107 release.
    private const string PinnedSpki =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEd/4WWaCXDSf/Vc4dW8cLpJwy/5X8PwPsc87fHgOrAKNTkf3locuDh89KDGzhoB905myQwq9o15vFAeyvyPrLyQ==";

    private static AppVersionInfo Release107() => new()
    {
        Platform = "win-x64",
        Version = "1.0.107",
        Url = "https://epharm.inkar.kz/downloads/epharm-posm-1.0.107-fa4574b079ba-compat.zip",
        Sha256 = "c3c61db92448964482acc252b81913241bed7da5bb250f368253a8177497cbc1",
        Mandatory = false,
        ManifestSignature = "MEUCIADqsnoJ2lYJUYP8qA9EhF/SlCmM3A1cIEV3NOBlrZTrAiEAkm9RrYi2GgF6LaD7HkT8Jqkx4nMhs96nnr3jLJSpSrk=",
    };

    [Fact]
    public void RunsOnDotNetFramework() =>
        Assert.StartsWith(".NET Framework", System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription);

    [Fact]
    public void TheRealSignedProductionReleaseVerifies() =>
        Assert.True(UpdateManifestVerifier.Verify(Release107(), PinnedSpki));

    [Fact]
    public void AnyChangedFieldOrKeyIsRejected()
    {
        static AppVersionInfo Changed(Action<AppVersionInfo> change) { var r = Release107(); change(r); return r; }
        Assert.False(UpdateManifestVerifier.Verify(Changed(r => r.Version = "1.0.108"), PinnedSpki));
        Assert.False(UpdateManifestVerifier.Verify(Changed(r => r.Platform = "win7-x86"), PinnedSpki));
        Assert.False(UpdateManifestVerifier.Verify(Changed(r => r.Url += "x"), PinnedSpki));
        Assert.False(UpdateManifestVerifier.Verify(Changed(r => r.Mandatory = true), PinnedSpki));
        Assert.False(UpdateManifestVerifier.Verify(Release107(), PinnedSpki.Replace("d/4WW", "d/4WX")));
        Assert.False(UpdateManifestVerifier.Verify(Release107(), ""));
        Assert.False(UpdateManifestVerifier.Verify(Changed(r => r.ManifestSignature = "not base64!"), PinnedSpki));
    }

    [Theory]
    [InlineData("a; b ,,c ;", "a|b|c")]
    [InlineData("  ;  , ", "")]
    public void SplitTrimmedOnFramework(string value, string expected) =>
        Assert.Equal(expected, string.Join("|", FrameworkCompat.SplitTrimmed(value, new[] { ';', ',' })));

    [Fact]
    public void JunctionIsALinkedDirectoryAndAPlainOneIsNot()
    {
        var root = Path.Combine(Path.GetTempPath(), "epharm-win7-" + Guid.NewGuid().ToString("N"));
        var target = Path.Combine(root, "target");
        var link = Path.Combine(root, "link");
        Directory.CreateDirectory(target);
        try
        {
            Assert.False(FrameworkCompat.IsLinkedDirectory(target));
            Assert.False(FrameworkCompat.IsLinkedDirectory(Path.Combine(root, "missing")));
            using (var p = Process.Start(new ProcessStartInfo("cmd.exe", $"/c mklink /J \"{link}\" \"{target}\"")
                   { CreateNoWindow = true, UseShellExecute = false })!) p.WaitForExit();
            Assert.True(FrameworkCompat.IsLinkedDirectory(link));
        }
        finally
        {
            if (Directory.Exists(link)) Directory.Delete(link); // removes the junction, never the target's content
            Directory.Delete(root, true);
        }
    }
}
