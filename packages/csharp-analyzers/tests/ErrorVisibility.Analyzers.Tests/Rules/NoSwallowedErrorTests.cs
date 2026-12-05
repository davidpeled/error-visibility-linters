using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class NoSwallowedErrorTests
{
    [Theory]
    [InlineData("try { } catch (Exception ex) { Console.Beep(); }")]
    [InlineData("try { } catch (IOException) { logger.LogWarning(\"read failed\"); }")]
    [InlineData("try { } catch { var found = false; }")]
    [InlineData("try { } catch (Exception ex) { Action later = () => throw new OrderException(\"x\"); later(); }")]
    [InlineData("try { } catch (Exception ex) { var other = new { ex = 1 }; _ = other.ex; }")]
    public void Reports_a_catch_that_neither_uses_the_exception_nor_throws(string body) =>
        Assert.Equal(["ERV002 14:9"], Analyze.Method(body).Only("ERV002").Brief());

    [Theory]
    [InlineData("try { } catch (Exception ex) { logger.LogError(ex, \"failed\"); }")]
    [InlineData("try { } catch (Exception ex) when (ex.Message.Length > 0) { var found = false; }")]
    [InlineData("try { } catch (IOException) { throw; }")]
    [InlineData("try { } catch (IOException ex) { throw new OrderException(\"x\", ex); }")]
    [InlineData("try { } catch (IOException) { _ = 1 > 0 ? 1 : throw new InvalidOperationException(); }")]
    [InlineData("try { } catch (IOException) { }")]
    public void Allows_a_catch_that_uses_the_exception_or_throws(string body) =>
        Assert.Empty(Analyze.Method(body).Only("ERV002"));

    [Fact]
    public void Allowed_types()
    {
        var settings = Analyze.Settings(("error_visibility.rules.no-swallowed-error.allowed_types", "OperationCanceledException"));
        Assert.Empty(Analyze.Method("try { } catch (OperationCanceledException) { return; }", settings).Only("ERV002"));
        Assert.Single(Analyze.Method("try { } catch (IOException) { return; }", settings).Only("ERV002"));
    }
}
