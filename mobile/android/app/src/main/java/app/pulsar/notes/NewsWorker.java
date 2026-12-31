package app.pulsar.notes;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Tells you what Muse sent back while the app is closed. Muse leaves its answers
 * in the online Pulsar, and this looks there: every 15 minutes, which is the
 * shortest that Android allows, and more often just after you gave Muse a task.
 */
public class NewsWorker extends Worker {

    private static final String CHANNEL = "muse";
    private static final String TOLD = "told";
    private static final String TRY = "try";
    private static final int QUICK_TRIES = 10;
    private static final int QUICK_MINUTES = 3;

    public NewsWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    static void schedule(Context context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "news",
            ExistingPeriodicWorkPolicy.KEEP,
            new PeriodicWorkRequest.Builder(NewsWorker.class, 15, TimeUnit.MINUTES).setConstraints(online()).build()
        );
    }

    /** One look, and more after it while Muse still has a task. */
    static void lookSoon(Context context, int tries, int minutes) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            "news-soon",
            // The next look is planned by the one before, which is still running then.
            tries == 1 ? ExistingWorkPolicy.REPLACE : ExistingWorkPolicy.APPEND_OR_REPLACE,
            new OneTimeWorkRequest.Builder(NewsWorker.class)
                .setInputData(new Data.Builder().putInt(TRY, tries).build())
                .setInitialDelay(minutes, TimeUnit.MINUTES)
                .setConstraints(online())
                .build()
        );
    }

    @NonNull
    @Override
    public Result doWork() {
        String address = Server.address(getApplicationContext());
        // Home tells the news itself while the app is open.
        if (address == null || MainActivity.visible) return Result.success();
        int tries = getInputData().getInt(TRY, 0);
        boolean waiting = true;
        try {
            Server.Answer answer = Server.get(address, "/api/agent/inbox", true);
            // Signed out. There is nothing to look for until you log in again.
            if (answer.status == 401) return Result.success();
            if (answer.status == 200) {
                JSONObject inbox = new JSONObject(answer.body);
                waiting = inbox.getInt("waiting") > 0;
                tell(inbox.getJSONArray("news"));
            }
        } catch (IOException | JSONException error) {
            // The next look may work.
        }
        if (tries > 0 && tries < QUICK_TRIES && waiting && !isStopped()) {
            lookSoon(getApplicationContext(), tries + 1, QUICK_MINUTES);
        }
        return Result.success();
    }

    private void tell(JSONArray news) throws JSONException {
        Context context = getApplicationContext();
        boolean allowed = Build.VERSION.SDK_INT < 33
            || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        if (!allowed || MainActivity.visible) return;

        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
            new NotificationChannel(CHANNEL, "Answers from Muse", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent open = PendingIntent.getActivity(
            context, 0,
            new Intent(context, MainActivity.class).putExtra(MainActivity.OPEN_HOME, true),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        Set<String> before = Server.prefs(context).getStringSet(TOLD, Collections.emptySet());
        Set<String> told = new HashSet<>();
        for (int i = 0; i < news.length(); i++) {
            JSONObject item = news.getJSONObject(i);
            String id = item.getString("id");
            told.add(id);
            if (before.contains(id)) continue;
            String text = item.getString("text");
            manager.notify(id, 1, new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_pulse)
                .setContentTitle("Pulsar")
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
        }
        Server.prefs(context).edit().putStringSet(TOLD, told).apply();
    }
}
