using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class NoEmptyCatchTests
{
    [Theory]
    [InlineData("try { } catch { }")]
    [InlineData("try { } catch (IOException) { }")]
    [InlineData("try { } catch (Exception ex) { /* ignore */ }")]
    public void Reports_an_empty_catch(string body) =>
        Assert.Equal(["ERV001 14:9"], Analyze.Method(body).Only("ERV001").Brief());

    [Theory]
    [InlineData("try { } catch (IOException ex) { logger.LogWarning(ex, \"read failed\"); }")]
    [InlineData("try { } catch (IOException) { throw; }")]
    [InlineData("try { } finally { }")]
    public void Allows_a_catch_with_code(string body) =>
        Assert.Empty(Analyze.Method(body).Only("ERV001"));

    [Fact]
    public void Allowed_types()
    {
        var settings = Analyze.Settings(("error_visibility.rules.no-empty-catch.allowed_types", "OperationCanceledException"));
        Assert.Empty(Analyze.Method("try { } catch (OperationCanceledException) { }", settings).Only("ERV001"));
        Assert.Single(Analyze.Method("try { } catch (System.IO.IOException) { }", settings).Only("ERV001"));
        Assert.Single(Analyze.Method("try { } catch { }", settings).Only("ERV001"));
    }
}
