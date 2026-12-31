package app.pulsar.notes;

import android.Manifest;
import android.app.DownloadManager;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.widget.Toast;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;

/** What pages can ask the app to do. The site uses it through lib/phone.ts. */
@CapacitorPlugin(
    name = "Pulsar",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class PulsarPlugin extends Plugin {

    @PluginMethod
    public void getAddress(PluginCall call) {
        call.resolve(new JSObject().put("address", Server.address(getContext())));
    }

    /** Checks the address, keeps it and opens it. */
    @PluginMethod
    public void setAddress(PluginCall call) {
        String address = Server.clean(getContext(), call.getString("address", ""));
        if (address == null) {
            call.reject("Type an address such as my-pulsar.vercel.app");
            return;
        }
        new Thread(() -> {
            String problem = Server.problemAt(address);
            if (problem != null) {
                call.reject(problem);
                return;
            }
            Server.setAddress(getContext(), address);
            call.resolve();
            restart();
        }).start();
    }

    /** Opens Pulsar again after it could not be reached. */
    @PluginMethod
    public void open(PluginCall call) {
        call.resolve();
        restart();
    }

    private void restart() {
        getActivity().runOnUiThread(() -> getActivity().recreate());
    }

    @PluginMethod
    public void download(PluginCall call) {
        String path = call.getString("path", "");
        String name = call.getString("name", "").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        String address = Server.address(getContext());
        if (address == null || !path.matches("/api/files/[0-9a-fA-F-]{36}") || name.isEmpty()) {
            call.reject("Could not download the file");
            return;
        }
        new Thread(() -> {
            try {
                // Pulsar answers with a link that works without the session.
                Server.Answer answer = Server.get(address, path, true);
                if (answer.status != 302 || answer.location == null) throw new IOException("Status " + answer.status);
                getContext().getSystemService(DownloadManager.class).enqueue(
                    new DownloadManager.Request(Uri.parse(answer.location))
                        .setTitle(name)
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                );
                getActivity().runOnUiThread(() ->
                    Toast.makeText(getContext(), "Saving to Downloads", Toast.LENGTH_SHORT).show());
                call.resolve();
            } catch (IOException | RuntimeException error) {
                call.reject("Could not download the file");
            }
        }).start();
    }

    @PluginMethod
    public void allowNotifications(PluginCall call) {
        // Older phones allow them without asking.
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "notificationsAnswered");
        } else {
            call.resolve();
        }
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        call.resolve();
    }
}
