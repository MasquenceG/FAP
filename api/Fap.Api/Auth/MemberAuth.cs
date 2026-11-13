using Fap.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Fap.Api.Auth;

/// <summary>Identifie le membre à partir de la clé de son lien personnel, envoyée en en-tête.</summary>
public class MemberFilter(FapDb db) : IEndpointFilter
{
    public const string HeaderName = "X-Fap-Key";
    private const string ItemKey = "fap.member";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var key = http.Request.Headers[HeaderName].ToString();
        if (string.IsNullOrEmpty(key))
        {
            return Results.Unauthorized();
        }

        var member = await db.Members.AsNoTracking().FirstOrDefaultAsync(m => m.AccessKey == key);
        if (member is null)
        {
            return Results.Unauthorized();
        }

        http.Items[ItemKey] = member;
        return await next(context);
    }

    public static Member Current(HttpContext http) => (Member)http.Items[ItemKey]!;
}

/// <summary>À placer après <see cref="MemberFilter"/> : réserve la route à l'admin.</summary>
public class AdminFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next) =>
        MemberFilter.Current(context.HttpContext).IsAdmin
            ? await next(context)
            : Results.StatusCode(StatusCodes.Status403Forbidden);
}
