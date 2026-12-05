using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class NoGenericErrorTests
{
    [Theory]
    [InlineData("throw new Exception(\"order not found\");")]
    [InlineData("throw new System.Exception();")]
    [InlineData("throw new ApplicationException(\"x\");")]
    [InlineData("_ = 1 > 0 ? 1 : throw new Exception(\"x\");")]
    public void Reports_a_generic_exception(string body) =>
        Assert.Single(Analyze.Method(body).Only("ERV006"));

    [Theory]
    [InlineData("throw new OrderException(\"x\");")]
    [InlineData("throw new InvalidOperationException(\"x\");")]
    [InlineData("var e = new Exception(\"built, not thrown\");")]
    [InlineData("try { } catch (Exception ex) { logger.LogError(ex, \"x\"); throw; }")]
    [InlineData("Exception e = 1 > 0 ? null! : throw new(\"x\");")]
    public void Allows_a_specific_exception(string body) =>
        Assert.Empty(Analyze.Method(body).Only("ERV006"));

    [Fact]
    public void Generic_errors()
    {
        var settings = Analyze.Settings(("error_visibility.rules.no-generic-error.generic_errors", "InvalidOperationException"));
        Assert.Single(Analyze.Method("throw new InvalidOperationException();", settings).Only("ERV006"));
        Assert.Empty(Analyze.Method("throw new Exception();", settings).Only("ERV006"));
    }
}
