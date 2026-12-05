// expect: ERV001
using System.Collections.Generic;
using System.Text.Json;

namespace Ordering;

// The parse error disappears: the order silently keeps its old settings.
public static class NoEmptyCatch
{
    public static Dictionary<string, string> ReadSettings(string raw)
    {
        var settings = new Dictionary<string, string>();
        try
        {
            settings = JsonSerializer.Deserialize<Dictionary<string, string>>(raw) ?? settings;
        }
        catch (JsonException)
        {
            // ignore
        }

        return settings;
    }
}
