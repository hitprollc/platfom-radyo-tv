package app.platfom.admin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONArray;
import org.json.JSONObject;

/** Bouton "Relanse" ki sou yon alèt. */
public final class Aksyon extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) {
    PendingResult done = goAsync();
    String sid = i.getStringExtra("s"), tag = i.getStringExtra("tag"), name = i.getStringExtra("non");
    int ch = i.getIntExtra("ch", 0);
    new Thread(() -> {
      JSONObject p = Kof.plan(c);
      boolean ok = false;
      try {
        JSONArray L = p.getJSONArray("L");
        for (int k = 0; k < L.length(); k++) if (L.getJSONObject(k).getString("id").equals(sid)) ok = Rezo.api(L.getJSONObject(k), "POST", "/channels/" + ch + "/power", "{\"do\":\"restart\"}", 9000).getInt("s") < 300;
      } catch (Exception e) { ok = false; }
      Avi.show(c, tag, Avi.base(c, "enfo", name, Avi.t(p, ok ? "ap" : "echwe"), "/" + sid + "/ch/" + ch).build());
      done.finish();
    }).start();
  }
}
