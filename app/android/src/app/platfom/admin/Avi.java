package app.platfom.admin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Notifikasyon yo, ak fason app la siveye sèvè yo. */
final class Avi {
  static final int SUIV = 1, JOB = 7;

  static String t(JSONObject p, String k) { JSONObject T = p.optJSONObject("T"); return T == null ? k : T.optString(k, k); }

  static void channels(Context c, JSONObject p) {
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel("alet", t(p, "alet"), NotificationManager.IMPORTANCE_HIGH));
    m.createNotificationChannel(new NotificationChannel("ekip", t(p, "ekip"), NotificationManager.IMPORTANCE_HIGH));
    m.createNotificationChannel(new NotificationChannel("enfo", "Info", NotificationManager.IMPORTANCE_LOW));
    NotificationChannel k = new NotificationChannel("suiv", t(p, "koneksyon"), NotificationManager.IMPORTANCE_MIN);
    k.setShowBadge(false);
    m.createNotificationChannel(k);
  }

  static PendingIntent tap(Context c, String hash) {
    return PendingIntent.getActivity(c, 0, new Intent(c, Paj.class).setAction("ale").setData(Uri.parse("app:" + hash)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  static Notification.Builder base(Context c, String ch, String title, String text, String hash) {
    return new Notification.Builder(c, ch).setSmallIcon(R.drawable.alet).setColor(c.getColor(R.color.ikon)).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(tap(c, hash)).setAutoCancel(true);
  }

  static void show(Context c, String tag, Notification n) { c.getSystemService(NotificationManager.class).notify(tag, 2, n); }

  /** Yon evènman ki soti nan API a. Dènye eta yon chèn ranplase sa ki te la anvan an. */
  static void event(Context c, JSONObject p, JSONObject s, JSONObject e, JSONObject names) {
    JSONObject d = e.optJSONObject("data");
    if (d == null) d = new JSONObject();
    boolean on = d.optInt("on", d.optBoolean("on") ? 1 : 0) == 1, loud = false, again = false;
    int ch = e.optInt("channel");
    String type = e.optString("type"), k, x = "";
    switch (type) {
      case "channel":
        if ("crash".equals(d.optString("why"))) { k = on ? "leve" : "tonbe"; loud = again = !on; }
        else if (on) { c.getSystemService(NotificationManager.class).cancel(s.optString("id") + ":channel:" + ch, 2); return; }
        else { k = "kanpe"; again = true; }
        break;
      case "live": if (!on) return; k = "live"; x = d.optString("dj"); break;
      case "source": k = "source"; loud = true; break;
      case "silence": k = on ? "silans" : "son"; loud = again = on; break;
      case "service": k = on ? "sevis1" : "sevis"; loud = !on; x = d.optString("name"); break;
      case "disk": k = "disk"; loud = true; x = d.optInt("used") + "%"; break;
      case "backup": k = "kopi"; loud = true; x = d.optString("error"); break;
      case "team": team(c, p, s, d); return;
      case "ijans":
        if (d.optInt("on") != 1) return;
        show(c, s.optString("id") + ":ijans", base(c, "alet", t(p, "ijans"), d.optString("who") + ": " + d.optString("text"), "/" + s.optString("id") + "/ijans").setSubText(s.optString("name")).build());
        return;
      default: return;
    }
    String id = s.optString("id"), name = ch > 0 ? names.optString("" + ch, s.optString("name")) : s.optString("name"), tag = id + ":" + type + ":" + ch;
    Notification.Builder b = base(c, loud ? "alet" : "enfo", name, t(p, k) + (x.isEmpty() || x.equals("null") ? "" : ": " + x), "/" + id + (ch > 0 ? "/ch/" + ch : type.equals("disk") || type.equals("service") || type.equals("backup") ? "/sv" : "/al")).setWhen(e.optLong("t") * 1000).setShowWhen(true);
    if (ch > 0 && !s.optString("name").equals(name)) b.setSubText(s.optString("name"));
    if (again) {
      Intent i = new Intent(c, Aksyon.class).setAction("relanse").setData(Uri.parse("app:" + tag)).putExtra("s", id).putExtra("ch", ch).putExtra("tag", tag).putExtra("non", name);
      Notification.Action.Builder a = new Notification.Action.Builder(null, t(p, "relanse"), PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
      // Ekran fèmen: Android mande anprent lan oswa kòd la anvan l relanse yon chèn.
      if (Build.VERSION.SDK_INT >= 31) a.setAuthenticationRequired(true);
      b.addAction(a.build());
    }
    show(c, tag, b.build());
  }

  /** Yon mesaj nan chat ekip la: pa pou moun ki ekri l la, ni lè app la deja devan je w. Mesaj ijans la gen pwòp notifikasyon pa l. */
  private static void team(Context c, JSONObject p, JSONObject s, JSONObject d) {
    int u = d.optInt("user");
    if (Paj.devan || u > 0 && (u == s.optInt("uid") || d.optString("kind").equals("ijans"))) return;
    int v = d.optInt("voice");
    show(c, s.optString("id") + ":ekip", base(c, "ekip", d.optString("who"), v > 0 ? t(p, "vwa") + " (" + v + " s)" : d.optString("text"), "/" + s.optString("id") + "/chat").setSubText(s.optString("name")).build());
  }

  /** Sèvè a pa reponn, oswa li tounen. */
  static void server(Context c, JSONObject p, JSONObject s, String k) {
    show(c, s.optString("id") + ":sevè", base(c, k.equals("reponn") ? "enfo" : "alet", s.optString("name"), t(p, k), "/" + s.optString("id") + "/sv").build());
  }

  static boolean online(Context c) {
    ConnectivityManager m = c.getSystemService(ConnectivityManager.class);
    NetworkCapabilities n = m.getNetworkCapabilities(m.getActiveNetwork());
    return n != null && n.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
  }

  static JSONObject names(JSONObject s) throws Exception {
    JSONObject r = Rezo.api(s, "GET", "/channels", null, 20000), o = new JSONObject();
    if (r.getInt("s") != 200) throw new Refize(r.getInt("s"));
    JSONArray L = new JSONArray(r.getString("b"));
    for (int i = 0; i < L.length(); i++) o.put(L.getJSONObject(i).getString("id"), L.getJSONObject(i).getString("name"));
    return o;
  }

  static final class Refize extends java.io.IOException {
    final int http;
    Refize(int s) { super("http " + s); http = s; }
  }

  static long last(Context c, JSONObject s) { return Kof.prefs(c).getLong("dènye-" + s.optString("id"), -1); }
  static void last(Context c, JSONObject s, long n) { Kof.prefs(c).edit().putLong("dènye-" + s.optString("id"), n).apply(); }

  /** Limen oswa etenn siveyans lan jan reglaj yo mande l. */
  static void apply(Context c) {
    JSONObject p = Kof.plan(c);
    String m = p.optString("mode", "non");
    JobScheduler j = c.getSystemService(JobScheduler.class);
    boolean any = p.optJSONArray("L") != null && p.optJSONArray("L").length() > 0;
    if (!m.equals("non")) channels(c, p);
    if (any && m.equals("15")) j.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Vizit.class)).setPeriodic(15 * 60000).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    else j.cancel(JOB);
    Intent i = new Intent(c, Siveye.class);
    if (any && m.equals("la")) c.startForegroundService(i); else c.stopService(i);
  }
}
