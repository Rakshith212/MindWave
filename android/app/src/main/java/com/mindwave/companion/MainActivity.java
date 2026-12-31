package com.mindwave.companion;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String MINDWAVE_URL = "https://mindwave-w3wm.onrender.com/";
    private NotificationManager notificationManager;
    private TextView status;
    private Boolean pendingDnd;
    private String returnUrl;
    private boolean returnAfterPermission;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        notificationManager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        showCompanionScreen();
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pendingDnd != null && hasPolicyAccess()) {
            boolean enabled = pendingDnd;
            pendingDnd = null;
            applyDnd(enabled, returnAfterPermission);
        } else {
            updateStatus();
        }
    }

    private void showCompanionScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(28), dp(42), dp(28), dp(28));
        root.setBackgroundColor(Color.rgb(9, 9, 19));

        TextView title = new TextView(this);
        title.setText("MindWave");
        title.setTextColor(Color.WHITE);
        title.setTextSize(30);
        title.setGravity(Gravity.CENTER);
        root.addView(title, matchWrap());

        TextView subtitle = new TextView(this);
        subtitle.setText("Android Do Not Disturb companion");
        subtitle.setTextColor(Color.rgb(190, 183, 211));
        subtitle.setTextSize(16);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subtitleParams = matchWrap();
        subtitleParams.topMargin = dp(8);
        root.addView(subtitle, subtitleParams);

        status = new TextView(this);
        status.setTextColor(Color.rgb(213, 207, 229));
        status.setTextSize(15);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(24), 0, dp(24));
        root.addView(status, matchWrap());

        Button permission = button("Grant DND access");
        permission.setOnClickListener(v -> openPolicySettings());
        root.addView(permission, buttonParams());

        Button enable = button("Turn on Do Not Disturb");
        enable.setOnClickListener(v -> applyDnd(true, false));
        root.addView(enable, buttonParams());

        Button disable = button("Turn off Do Not Disturb");
        disable.setOnClickListener(v -> applyDnd(false, false));
        root.addView(disable, buttonParams());

        Button open = button("Open MindWave");
        open.setOnClickListener(v -> openMindWave());
        root.addView(open, buttonParams());

        TextView note = new TextView(this);
        note.setText("Android applies its system DND rules. Review which people and apps are allowed in your phone’s DND settings.");
        note.setTextColor(Color.rgb(160, 154, 177));
        note.setTextSize(13);
        note.setGravity(Gravity.CENTER);
        note.setPadding(0, dp(20), 0, 0);
        root.addView(note, matchWrap());

        setContentView(root);
        updateStatus();
    }

    private void handleIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"mindwave".equals(data.getScheme()) || !"dnd".equals(data.getHost())) return;
        String action = data.getQueryParameter("action");
        if (!"enable".equals(action) && !"disable".equals(action)) return;
        returnUrl = safeReturnUrl(data.getQueryParameter("return"));
        applyDnd("enable".equals(action), true);
    }

    private String safeReturnUrl(String value) {
        if (value == null) return null;
        Uri uri = Uri.parse(value);
        if ("https".equals(uri.getScheme()) && "mindwave-w3wm.onrender.com".equals(uri.getHost())) return value;
        return null;
    }

    private void applyDnd(boolean enabled, boolean returnToWeb) {
        if (!hasPolicyAccess()) {
            pendingDnd = enabled;
            returnAfterPermission = returnToWeb;
            openPolicySettings();
            return;
        }
        try {
            notificationManager.setInterruptionFilter(enabled
                    ? NotificationManager.INTERRUPTION_FILTER_NONE
                    : NotificationManager.INTERRUPTION_FILTER_ALL);
            Toast.makeText(this, enabled ? "Do Not Disturb is on" : "Do Not Disturb is off", Toast.LENGTH_SHORT).show();
            updateStatus();
            if (returnToWeb) returnToMindWave(enabled);
        } catch (SecurityException error) {
            status.setText("Android did not grant DND access. Open the permission screen and allow MindWave DND Companion.");
        }
    }

    private boolean hasPolicyAccess() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || notificationManager.isNotificationPolicyAccessGranted();
    }

    private void openPolicySettings() {
        if (hasPolicyAccess()) {
            updateStatus();
            return;
        }
        try {
            startActivity(new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS));
            Toast.makeText(this, "Allow MindWave DND Companion, then return here.", Toast.LENGTH_LONG).show();
        } catch (ActivityNotFoundException error) {
            status.setText("Open Android Settings and search for Do Not Disturb access for MindWave DND Companion.");
        }
    }

    private void returnToMindWave(boolean enabled) {
        Uri destination = Uri.parse(returnUrl == null ? MINDWAVE_URL : returnUrl)
                .buildUpon().appendQueryParameter("mindwaveDnd", enabled ? "on" : "off").build();
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, destination));
            finish();
        } catch (ActivityNotFoundException ignored) {
            updateStatus();
        }
    }

    private void openMindWave() {
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(MINDWAVE_URL)));
    }

    private void updateStatus() {
        if (status == null) return;
        if (!hasPolicyAccess()) {
            status.setText("Pairing step 1 of 1: grant this companion Android’s Do Not Disturb access. Then MindWave can control system DND on this phone.");
        } else {
            status.setText("Connected on this phone. Notification Policy access is granted. DND controls are ready.");
        }
    }

    private Button button(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextColor(Color.WHITE);
        button.setAllCaps(false);
        return button;
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    private LinearLayout.LayoutParams buttonParams() {
        LinearLayout.LayoutParams params = matchWrap();
        params.topMargin = dp(10);
        return params;
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }
}
