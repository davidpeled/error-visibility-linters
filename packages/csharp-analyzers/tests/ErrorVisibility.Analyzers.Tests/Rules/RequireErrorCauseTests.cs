using System;
using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class RequireErrorCauseTests
{
    [Theory]
    [InlineData("try { } catch (IOException ex) { throw new OrderException(\"read failed\"); }", "Pass it as the inner exception: `new OrderException(message, ex)`")]
    [InlineData("try { } catch (IOException ex) { throw new OrderException(ex.Message); }", "inner exception")]
    [InlineData("try { } catch (IOException ex) { throw new InvalidOperationException(); }", "inner exception")]
    [InlineData("try { } catch (IOException ex) { OrderException e = 1 > 0 ? null! : throw new(\"x\"); }", "new Exception(message, ex)")]
    [InlineData("try { } catch (IOException) { throw new OrderException(\"read failed\"); }", "does not name it")]
    [InlineData("try { } catch (IOException ex) { throw ex; }", "Rethrow with `throw;`")]
    public void Reports_a_throw_that_drops_the_caught_exception(string body, string message)
    {
        var problems = Analyze.Method(body).Only("ERV004");
        Assert.Single(problems);
        Assert.Contains(message, problems[0].GetMessage(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("try { } catch (IOException ex) { throw new OrderException(\"read failed\", ex); }")]
    [InlineData("try { } catch (IOException ex) { throw new OrderException(\"read failed\", inner: ex); }")]
    [InlineData("try { } catch (IOException) { throw; }")]
    [InlineData("try { } catch (IOException ex) { throw Wrap(ex); } static Exception Wrap(Exception e) => e;")]
    [InlineData("try { } catch (IOException ex) { Action later = () => throw new OrderException(\"x\"); logger.LogError(ex, \"x\"); }")]
    [InlineData("throw new OrderException(\"outside a catch\");")]
    public void Allows_a_throw_that_keeps_the_caught_exception(string body) =>
        Assert.Empty(Analyze.Method(body).Only("ERV004"));

    [Fact]
    public void Nested_catches_are_checked_once() =>
        Assert.Equal(
            ["ERV004 18:7"],
            Analyze.Method("try { } catch (IOException outer) {\ntry { } catch (Exception inner) {\nthrow new OrderException(\"x\", inner);\n}\nthrow new OrderException(\"y\");\n}").Only("ERV004").Brief());
}
