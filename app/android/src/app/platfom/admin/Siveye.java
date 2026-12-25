package app.platfom.admin;

import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Alèt touswit: yon koneksyon louvri ak chak sèvè. Evènman ki pase pandan yon koupi rive lè koneksyon an tounen. */
public final class Siveye extends Service {
  private final List<Fil> fils = new ArrayList<>();
  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent in, int f, int id) {
    JSONObject p = Kof.plan(this);
    Avi.channels(this, p);
    JSONArray L = p.optJSONArray("L");
    int n = L == null ? 0 : L.length();
    android.app.Notification k = Avi.base(this, "suiv", Avi.t(p, "suiv"), "", "/").setOngoing(true).setAutoCancel(false).setStyle(null).setContentText(null).build();
    if (Build.VERSION.SDK_INT >= 34) startForeground(Avi.SUIV, k, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(Avi.SUIV, k);
    stop();
    if (n == 0 || !p.optString("mode").equals("la")) { stopSelf(); return START_NOT_STICKY; }
    for (int i = 0; i < n; i++) { Fil x = new Fil(p, L.optJSONObject(i)); fils.add(x); x.start(); }
    return START_STICKY;
  }
  @Override public void onDestroy() { stop(); }
  private void stop() { for (Fil x : fils) x.end(); fils.clear(); }

  private final class Fil extends Thread {
    final JSONObject p, s;
    volatile boolean fini;
    volatile HttpURLConnection c;
    Fil(JSONObject p, JSONObject s) { super("siveye"); this.p = p; this.s = s; }
    void end() { fini = true; interrupt(); HttpURLConnection x = c; if (x != null) new Thread(x::disconnect).start(); }

    @Override public void run() {
      long bad = 0, wait = 3000;
      boolean said = false;
      while (!fini) {
        try {
          if (!Avi.online(Siveye.this)) { bad = 0; sleep(15000); continue; }
          JSONObject names = Avi.names(s);
          if (said) { Avi.server(Siveye.this, p, s, "reponn"); said = false; }
          bad = 0; wait = 3000;
          listen(names);
        } catch (InterruptedException e) { return; }
        catch (Exception e) {
          if (fini) return;
          boolean no = e instanceof Avi.Refize && (((Avi.Refize) e).http == 401 || ((Avi.Refize) e).http == 403) || Rezo.lot(e) != null;
          if (no) { Avi.server(Siveye.this, p, s, "kle"); return; }
          if (bad == 0) bad = System.currentTimeMillis();
          // Yon ti koupi pa yon alèt: nou tann 90 segonn.
          else if (!said && System.currentTimeMillis() - bad > 90000 && Avi.online(Siveye.this)) { Avi.server(Siveye.this, p, s, "pa"); said = true; }
        }
        try { sleep(wait); } catch (InterruptedException e) { return; }
        wait = Math.min(wait * 2, said ? 120000 : 20000);
      }
    }

    private void listen(JSONObject names) throws Exception {
      long last = Avi.last(Siveye.this, s);
      c = Rezo.open(s.getString("url") + "/api/v1/events?types=" + p.optString("types") + (last >= 0 ? "&after=" + last : ""), s.optString("pin"), 60000);
      c.setRequestProperty("authorization", "Bearer " + s.getString("key"));
      c.setRequestProperty("accept", "text/event-stream");
      c.setRequestProperty("accept-encoding", "identity");
      try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
        for (String l; !fini && (l = r.readLine()) != null; ) {
          if (!l.startsWith("data: ")) continue;
          JSONObject e = new JSONObject(l.substring(6));
          int ch = e.optInt("channel");
          if (ch > 0 && !names.has("" + ch)) names = Avi.names(s);
          Avi.event(Siveye.this, p, s, e, names);
          Avi.last(Siveye.this, s, e.getLong("id"));
          if (ch > 0) Widget.refresh(Siveye.this);
        }
      } finally { c.disconnect(); }
    }
  }
}
