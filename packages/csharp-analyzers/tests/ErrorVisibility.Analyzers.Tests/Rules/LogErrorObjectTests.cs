using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class LogErrorObjectTests
{
    [Theory]
    [InlineData("logger.LogError(ex.Message)")]
    [InlineData("logger.LogError($\"read failed: {ex}\")")]
    [InlineData("logger.LogError(\"read failed: {Reason}\", ex)")]
    [InlineData("logger.LogError(\"read failed: \" + ex)")]
    [InlineData("logger.LogError(\"read failed: {Message}\", ex.Message)")]
    [InlineData("Log.LogError(ex.ToString())")]
    [InlineData("logger.LogError(message: ex.Message)")]
    public void Reports_a_log_call_that_keeps_only_the_text(string call) =>
        Assert.Single(Analyze.File("Code.cs", Source(call)).Only("ERV005"));

    [Theory]
    [InlineData("logger.LogError(ex, \"read failed\")")]
    [InlineData("logger.LogError(ex, \"read failed: {Reason}\", ex.Message)")]
    [InlineData("logger.LogError(exception: ex, message: \"read failed\")")]
    [InlineData("logger.LogError(message: \"read failed\", exception: ex)")]
    [InlineData("logger.LogError(\"read failed\")")]
    [InlineData("metrics.LogError(ex.Message)")]
    [InlineData("logger.Child(ex.Message)")]
    [InlineData("Factory().LogError(ex.Message)")]
    public void Allows_a_log_call_that_passes_the_exception(string call) =>
        Assert.Empty(Analyze.File("Code.cs", Source(call)).Only("ERV005"));

    [Fact]
    public void Custom_loggers()
    {
        var settings = Analyze.Settings(("error_visibility.loggers", "metrics"), ("error_visibility.log_methods", "LogError"));
        Assert.Single(Analyze.File("Code.cs", Source("metrics.LogError(ex.Message)"), settings).Only("ERV005"));
        Assert.Empty(Analyze.File("Code.cs", Source("logger.LogError(ex.Message)"), settings).Only("ERV005"));
    }

    [Fact]
    public void An_unnamed_exception_is_not_checked() =>
        Assert.Empty(Analyze.Method("try { } catch (IOException) { logger.LogError(\"failed\"); throw; }").Only("ERV005"));

    private static string Source(string call) => $$"""
        using System;
        using System.IO;

        public class Code
        {
            private static readonly Sink logger = new();
            private static readonly Sink metrics = new();
            private static readonly Code Log = new();

            public void LogError(string message) { }

            public void Run()
            {
                try { }
                catch (IOException ex)
                {
                    {{call}};
                    throw;
                }
            }

            private static Sink Factory() => logger;
        }

        public class Sink
        {
            public void LogError(string message, params object[] args) { }
            public void LogError(Exception exception, string message, params object[] args) { }
            public void LogError(string? message = null, Exception? exception = null) { }
            public void Child(string name) { }
        }
        """;
}
