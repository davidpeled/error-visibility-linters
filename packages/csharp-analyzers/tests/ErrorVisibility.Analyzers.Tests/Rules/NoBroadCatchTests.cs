using Xunit;

namespace ErrorVisibility.Analyzers.Tests.Rules;

public class NoBroadCatchTests
{
    [Theory]
    [InlineData("try { } catch (Exception ex) { logger.LogError(ex, \"failed\"); return; }")]
    [InlineData("try { } catch (System.Exception ex) { logger.LogError(ex, \"failed\"); }")]
    [InlineData("try { } catch (global::System.SystemException ex) { logger.LogError(ex, \"failed\"); }")]
    [InlineData("try { } catch (Exception ex) { object other = 1; if (other is string) { logger.LogError(ex, \"x\"); } }")]
    public void Reports_a_broad_catch(string body) =>
        Assert.Equal(["ERV003 14:9"], Analyze.Method(body).Only("ERV003").Brief());

    [Theory]
    [InlineData("try { } catch (IOException ex) { logger.LogError(ex, \"failed\"); }")]
    [InlineData("try { } catch (Exception ex) when (ex is IOException) { logger.LogError(ex, \"failed\"); }")]
    [InlineData("try { } catch (Exception ex) { if (ex is IOException io) { logger.LogError(io, \"x\"); } }")]
    [InlineData("try { } catch (Exception ex) { if (ex is IOException) { logger.LogError(ex, \"x\"); } }")]
    [InlineData("try { } catch (Exception ex) { var n = ex switch { IOException => 1, _ => 2 }; }")]
    [InlineData("try { } catch (Exception ex) { switch (ex) { case IOException: break; } }")]
    [InlineData("try { } catch (Exception ex) { logger.LogError(ex, \"failed\"); throw; }")]
    [InlineData("try { } catch (Exception) { return; }")]
    [InlineData("try { } catch (Exception) { }")]
    [InlineData("try { } catch { return; }")]
    public void Allows_a_narrow_or_rethrowing_catch(string body) =>
        Assert.Empty(Analyze.Method(body).Only("ERV003"));

    [Fact]
    public void Broad_types()
    {
        var settings = Analyze.Settings(("error_visibility.rules.no-broad-catch.broad_types", "IOException"));
        Assert.Single(Analyze.Method("try { } catch (IOException ex) { logger.LogError(ex, \"x\"); }", settings).Only("ERV003"));
        Assert.Empty(Analyze.Method("try { } catch (Exception ex) { logger.LogError(ex, \"x\"); }", settings).Only("ERV003"));
    }

    [Fact]
    public void Is_info_by_default() =>
        Assert.Equal(Microsoft.CodeAnalysis.DiagnosticSeverity.Info, Analyze.Method("try { } catch (Exception ex) { logger.LogError(ex, \"x\"); }").Only("ERV003")[0].Severity);
}
