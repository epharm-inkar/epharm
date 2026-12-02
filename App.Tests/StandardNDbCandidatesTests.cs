using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Sockets;
using CustomerDisplay.Services;
using Xunit;

namespace CustomerDisplay.Core.Tests;

/// <summary>
/// A second cash desk reads the Standard-N database on the pharmacy's main computer. The encrypted options.ini
/// password never opens Firebird, so the posm.json login must also be tried on that computer, not only on
/// localhost (92 tills without the database on 25.11.2026, all of them second cash desks).
/// </summary>
public sealed class StandardNDbCandidatesTests
{
    private const string Encrypted = "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF";

    [Fact]
    public void Second_cash_desk_tries_the_main_computer_with_the_posm_login_before_localhost()
    {
        var list = StandardNDbCandidates.Build(true, "MANAGER", null, "SYSDBA", Encrypted,
            "localhost", 3050, "SYSDBA", "config-login", "KASSA2");

        Assert.Equal(
            new[] { StandardNDbCandidates.OptionsIni, StandardNDbCandidates.OptionsServerWithConfigLogin, StandardNDbCandidates.ConfigFallback },
            list.Select(c => c.Source).ToArray());
        Assert.Equal(new[] { "MANAGER", "MANAGER", "localhost" }, list.Select(c => c.Host).ToArray());
        Assert.Equal(Encrypted, list[0].Password);
        Assert.Equal("config-login", list[1].Password);
        Assert.All(list, c => Assert.Equal(3050, c.Port));
    }

    [Theory]
    [InlineData("KASSA1", "KASSA1")]
    [InlineData("kassa1", "KASSA1")]
    [InlineData("localhost", "KASSA1")]
    [InlineData("127.0.0.1", "KASSA1")]
    [InlineData(null, "KASSA1")]
    [InlineData("", "KASSA1")]
    public void Database_on_this_computer_keeps_the_old_order(string? server, string machine)
    {
        var list = StandardNDbCandidates.Build(true, server, null, "SYSDBA", Encrypted,
            "localhost", 3050, "SYSDBA", "config-login", machine);

        Assert.Equal(
            new[] { StandardNDbCandidates.OptionsIni, StandardNDbCandidates.ConfigFallback },
            list.Select(c => c.Source).ToArray());
        Assert.Equal("localhost", list[^1].Host);
    }

    [Fact]
    public void Port_from_options_ini_is_kept_for_the_main_computer()
    {
        var list = StandardNDbCandidates.Build(true, "MANAGER", 3051, null, Encrypted,
            "localhost", 3050, "SYSDBA", "config-login", "KASSA2");

        Assert.Equal(new[] { 3051, 3051, 3050 }, list.Select(c => c.Port).ToArray());
        Assert.Equal("SYSDBA", list[0].User);
    }

    [Fact]
    public void Without_options_ini_only_the_posm_login_is_tried()
    {
        var list = StandardNDbCandidates.Build(false, "MANAGER", null, "SYSDBA", Encrypted,
            "localhost", 3050, "SYSDBA", "config-login", "KASSA2");

        var only = Assert.Single(list);
        Assert.Equal(StandardNDbCandidates.ConfigFallback, only.Source);
        Assert.Equal("localhost", only.Host);
    }

    [Fact]
    public void Same_login_twice_is_tried_once()
    {
        var list = StandardNDbCandidates.Build(true, "MANAGER", null, "sysdba", "config-login",
            "manager", 3050, "SYSDBA", "config-login", "KASSA2");

        Assert.Single(list);
        Assert.Equal("MANAGER", list[0].Host);
    }

    [Fact]
    public void Passwords_that_differ_only_in_case_are_both_tried()
    {
        var list = StandardNDbCandidates.Build(true, "MANAGER", null, "SYSDBA", "Config-Login",
            "localhost", 3050, "SYSDBA", "config-login", "KASSA2");

        Assert.Equal(3, list.Count);
    }

    [Fact]
    public void A_candidate_never_prints_its_password()
    {
        var list = StandardNDbCandidates.Build(true, "MANAGER", null, "SYSDBA", Encrypted,
            "localhost", 3050, "SYSDBA", "config-login", "KASSA2");

        Assert.All(list, c => Assert.DoesNotContain(c.Password, c.ToString()));
        Assert.Contains("MANAGER:3050", list[1].ToString());
    }

    private static List<StandardNDbCandidates.Candidate> SecondDesk() => StandardNDbCandidates.Build(true, "KASSA", null, "SYSDBA",
        Encrypted, "localhost", 3050, "SYSDBA", "config-login", "MANAGER");

    [Fact]
    public void A_rebooting_main_computer_never_moves_the_till_to_its_own_stale_database()
    {
        var list = SecondDesk();
        var down = new InvalidOperationException("wrapped", new SocketException((int)SocketError.TimedOut));

        Assert.True(StandardNDbCandidates.MayTryNext(list[0], list[1], down, true, "MANAGER")); // Same server, other login.
        Assert.False(StandardNDbCandidates.MayTryNext(list[1], list[2], down, true, "MANAGER")); // Another server.
    }

    [Fact]
    public void A_rejected_login_or_a_till_that_never_opened_the_cashier_server_keeps_the_fallback()
    {
        var list = SecondDesk();
        var rejected = new InvalidOperationException("Your user name and password are not defined.");
        var down = new TimeoutException();

        Assert.True(StandardNDbCandidates.MayTryNext(list[1], list[2], rejected, true, "MANAGER"));
        Assert.True(StandardNDbCandidates.MayTryNext(list[1], list[2], down, false, "MANAGER"));
    }

    [Fact]
    public void A_database_on_this_computer_keeps_the_fallback_on_any_error()
    {
        var list = StandardNDbCandidates.Build(true, "KASSA1", null, "SYSDBA", Encrypted,
            "localhost", 3050, "SYSDBA", "config-login", "KASSA1");

        Assert.True(StandardNDbCandidates.MayTryNext(list[0], list[1], new TimeoutException(), true, "KASSA1"));
    }

    [Theory]
    [InlineData("Unable to complete network request to host \"KASSA\".", true)]
    [InlineData("Connection timeout", true)]
    [InlineData("Your user name and password are not defined. Ask your database administrator to set up a Firebird login.", false)]
    public void Only_an_unanswering_server_counts_as_unreachable(string message, bool expected) =>
        Assert.Equal(expected, StandardNDbCandidates.IsServerUnreachable(new Exception(message)));

    [Fact]
    public void The_fallback_login_goes_first_only_while_it_is_fresh()
    {
        var list = SecondDesk();

        Assert.Equal(StandardNDbCandidates.ConfigFallback, StandardNDbCandidates.Order(list, list[2].Key, true)[0].Source);
        Assert.Equal(StandardNDbCandidates.OptionsIni, StandardNDbCandidates.Order(list, list[2].Key, false)[0].Source);
        // The login that works on the cashier's own server always stays first: a rejected one is not tried every poll.
        Assert.Equal(StandardNDbCandidates.OptionsServerWithConfigLogin, StandardNDbCandidates.Order(list, list[1].Key, false)[0].Source);
        Assert.Equal(StandardNDbCandidates.OptionsIni, StandardNDbCandidates.Order(list, null, true)[0].Source);
    }
}
