using System;
using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class NoConsoleErrorTests
{
    [Theory]
    [InlineData("Console.WriteLine(ex)", "`Console.WriteLine`")]
    [InlineData("Console.Error.WriteLine(ex)", "`Console.Error.WriteLine`")]
    [InlineData("System.Console.Error.WriteLine(ex)", "`Console.Error.WriteLine`")]
    [InlineData("global::System.Console.WriteLine(ex)", "`Console.WriteLine`")]
    [InlineData("Debug.WriteLine(ex)", "`Debug.WriteLine`")]
    [InlineData("System.Diagnostics.Trace.TraceError(ex.ToString())", "`Trace.TraceError`")]
    public void Reports_console_output_in_a_catch(string call, string message)
    {
        var problems = Analyze.Method($"try {{ }} catch (IOException ex) {{ {call}; throw; }}").Only("ERV007");
        Assert.Single(problems);
        Assert.Contains(message, problems[0].GetMessage(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("try { } catch (IOException ex) { logger.LogError(ex, \"x\"); throw; }")]
    [InlineData("Console.WriteLine(\"outside a catch\");")]
    [InlineData("try { } catch (IOException ex) { Func<Action> f = () => () => { }; f()(); logger.LogError(ex, \"x\"); throw; }")]
    public void Allows_the_logger(string body) =>
        Assert.Empty(Analyze.Method(body).Only("ERV007"));

    [Fact]
    public void Nested_catches_are_checked_once() =>
        Assert.Single(Analyze.Method("try { } catch (IOException) { try { } catch (Exception inner) { Console.WriteLine(inner); throw; } throw; }").Only("ERV007"));

    [Fact]
    public void Types()
    {
        var settings = Analyze.Settings(("error_visibility.rules.no-console-error.types", "Debug"));
        Assert.Empty(Analyze.Method("try { } catch (IOException ex) { Console.WriteLine(ex); throw; }", settings).Only("ERV007"));
        Assert.Single(Analyze.Method("try { } catch (IOException ex) { Debug.WriteLine(ex); throw; }", settings).Only("ERV007"));
    }
}
