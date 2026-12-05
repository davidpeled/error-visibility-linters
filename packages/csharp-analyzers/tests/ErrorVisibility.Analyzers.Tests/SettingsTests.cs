using System;
using System.Collections.Generic;
using System.Linq;
using ErrorVisibility.Analyzers.Rules;
using Xunit;

namespace ErrorVisibility.Analyzers.Tests;

public class SettingsTests
{
    private static Settings Build(params (string Key, string Value)[] pairs) =>
        Settings.Build(pairs.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal), RuleRegistry.Rules);

    [Fact]
    public void Defaults()
    {
        var settings = Build();
        Assert.Equal(["logger", "log"], settings.Loggers);
        Assert.Contains("LogError", settings.LogMethods);
        Assert.Equal(["Exception", "SystemException"], settings.OptionsFor(new NoBroadCatch()).List("broad_types"));
        Assert.Empty(settings.OptionsFor(new NoEmptyCatch()).List("allowed_types"));
    }

    [Fact]
    public void Loggers_log_methods_and_rule_options_are_read()
    {
        var settings = Build(
            ("loggers", "_Audit, Telemetry"),
            ("log_methods", "Record"),
            ("rules.no-broad-catch.broad_types", "Exception, IOException"));
        Assert.Equal(["audit", "telemetry"], settings.Loggers);
        Assert.Equal(["Record"], settings.LogMethods);
        Assert.Equal(["Exception", "IOException"], settings.OptionsFor(new NoBroadCatch()).List("broad_types"));
    }

    [Theory]
    [InlineData("colour", "error_visibility.colour is not a known setting")]
    [InlineData("rules.no-broad-catch", "needs a rule and an option")]
    [InlineData("rules.no-broad-catch.", "needs a rule and an option")]
    [InlineData("rules..x", "needs a rule and an option")]
    [InlineData("rules.no-broad-catch.colour", "colour is not an option of no-broad-catch. Options: broad_types.")]
    [InlineData("rules.log-error-object.colour", "Options: none.")]
    [InlineData("rules.no-such-rule.colour", "error_visibility.rules.no-such-rule is not a rule")]
    public void Unknown_keys_are_config_errors(string key, string message)
    {
        var error = Assert.Throws<ConfigException>(() => Build((key, "x")));
        Assert.Contains(message, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_config_error_is_reported_at_the_top_of_every_file()
    {
        var problems = Analyze.Files(
            [("A.cs", "class A {}"), ("B.cs", "class B {}")],
            Analyze.Settings(("error_visibility.colour", "red")));
        Assert.Equal(["ERV000 1:1", "ERV000 1:1"], problems.Brief());
        Assert.Contains("error_visibility.colour is not a known setting", problems[0].GetMessage(), StringComparison.Ordinal);
    }

    [Fact]
    public void Keys_are_read_without_case_and_other_keys_are_ignored()
    {
        var problems = Analyze.Method(
            "try { } catch (Exception ex) { Audit.Record(ex.Message); throw; }",
            Analyze.Settings(("Error_Visibility.Loggers", "audit"), ("Error_Visibility.Log_Methods", "Record"), ("dotnet_diagnostic.ERV001.severity", "error")));
        Assert.Equal(["ERV005"], problems.Codes());
    }

    [Fact]
    public void Settings_are_loaded_once_per_options_object()
    {
        var options = new Dictionary<string, string> { ["error_visibility.loggers"] = "audit" };
        var provider = new TestOptions(options);
        var first = ErrorVisibilityAnalyzer.LoadSettings(provider);
        Assert.Same(first, ErrorVisibilityAnalyzer.LoadSettings(provider));
        Assert.NotSame(first, ErrorVisibilityAnalyzer.LoadSettings(new TestOptions(options)));
    }

    private sealed class TestOptions(IReadOnlyDictionary<string, string> values) : Microsoft.CodeAnalysis.Diagnostics.AnalyzerConfigOptions
    {
        public override IEnumerable<string> Keys => values.Keys;

        public override bool TryGetValue(string key, out string value) => values.TryGetValue(key, out value!);
    }
}
