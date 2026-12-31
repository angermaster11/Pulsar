package app.pulsar.notes;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.CookieHandler;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/** The online Pulsar that this app opens, and requests to it outside of the page. */
final class Server {

    private static final String ADDRESS = "address";

    private Server() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("pulsar", Context.MODE_PRIVATE);
    }

    /** Such as https://pulsar.vercel.app, or null before it was typed in. */
    static String address(Context context) {
        return prefs(context).getString(ADDRESS, null);
    }

    static void setAddress(Context context, String address) {
        prefs(context).edit().putString(ADDRESS, address).apply();
    }

    static boolean isDebug(Context context) {
        return (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    /** Only the origin of what was typed, or null when it is not a web address. */
    static String clean(Context context, String typed) {
        String text = typed.trim();
        if (!text.contains("://")) text = "https://" + text;
        Uri uri = Uri.parse(text);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        // The microphone and the session need https. Test builds may use a computer.
        if (scheme.equals("http") && !isDebug(context)) scheme = "https";
        String host = uri.getHost();
        if (!scheme.matches("https?") || host == null || !host.matches("[A-Za-z0-9.-]+")) return null;
        if (!host.contains(".") && !isDebug(context)) return null;
        return scheme + "://" + host.toLowerCase() + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
    }

    static final class Answer {

        int status;
        String location;
        String body = "";
    }

    /** Does not follow redirects. With the session, it also keeps a session that was renewed. */
    static Answer get(String address, String path, boolean withSession) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address + path).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(30_000);
            CookieManager cookies = withSession ? CookieManager.getInstance() : null;
            String session = withSession ? cookies.getCookie(address) : null;
            // While the app is open, Capacitor already adds the cookies to every request.
            if (session != null && CookieHandler.getDefault() == null) connection.setRequestProperty("Cookie", session);

            Answer answer = new Answer();
            answer.status = connection.getResponseCode();
            answer.location = connection.getHeaderField("Location");
            if (withSession) {
                for (Map.Entry<String, List<String>> header : connection.getHeaderFields().entrySet()) {
                    if (!"set-cookie".equalsIgnoreCase(header.getKey())) continue;
                    for (String cookie : header.getValue()) cookies.setCookie(address, cookie);
                }
                cookies.flush();
            }
            InputStream stream = answer.status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream != null) {
                try (stream) {
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    byte[] part = new byte[8192];
                    for (int count; bytes.size() < 1_000_000 && (count = stream.read(part)) != -1; ) bytes.write(part, 0, count);
                    answer.body = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
                }
            }
            return answer;
        } finally {
            connection.disconnect();
        }
    }

    /** Null when Pulsar answers there and Muse can reach it too, otherwise what is wrong. */
    static String problemAt(String address) {
        Answer answer;
        try {
            // Where Muse asks for tasks. Without a key it says which key it wants.
            answer = get(address, "/api/mcp/tasks", false);
        } catch (IOException error) {
            return "Could not reach this address. Check it, and your internet connection.";
        }
        if (answer.status == 401 && answer.body.contains("Pulsar key")) return null;
        boolean vercelLogin = answer.status == 401
            || (answer.location != null && answer.location.startsWith("https://vercel.com/"));
        return vercelLogin
            ? "This address is behind Vercel's login, so Muse cannot use it either. Use the production address of the project, or turn off Deployment Protection."
            : "Pulsar does not answer at this address.";
    }
}
