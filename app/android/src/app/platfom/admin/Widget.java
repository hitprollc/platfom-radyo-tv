package app.platfom.admin;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

/** Ti kare ki sou ekran telefòn nan: moun k ap gade, moun k ap koute, ak eta chak chèn. */
public final class Widget extends AppWidgetProvider {
  static final int JOB = 8;
  private static final String ANKO = "app.platfom.admin.ANKO";
  private static final ExecutorService fil = Executors.newSingleThreadExecutor();
  private static final AtomicBoolean ap = new AtomicBoolean();

  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { chak15(c); later(c); }
  @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { later(c); }
  @Override public void onDisabled(Context c) { c.getSystemService(JobScheduler.class).cancel(JOB); }
  @Override public void onReceive(Context c, Intent i) { if (ANKO.equals(i.getAction())) later(c); else super.onReceive(c, i); }

  /** Android pa kite yon widget mande chif pi souvan pase chak 15 minit lè app la fèmen. */
  private static void chak15(Context c) {
    JobScheduler j = c.getSystemService(JobScheduler.class);
    if (j.getPendingJob(JOB) == null) j.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Vizit.class)).setPeriodic(15 * 60000).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
  }
  private void later(Context c) { PendingResult r = goAsync(); fil.execute(() -> { try { now(c); } finally { r.finish(); } }); }

  /** Plizyè demann youn dèyè lòt fè yon sèl rale. */
  static void refresh(Context x) {
    Context c = x.getApplicationContext();
    if (ids(c).length == 0 || !ap.compareAndSet(false, true)) return;
    fil.execute(() -> { try { Thread.sleep(1500); } catch (InterruptedException e) { /* kontinye */ } ap.set(false); now(c); });
  }
  private static int[] ids(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, Widget.class)); }

  private static void now(Context c) {
    int[] ids = ids(c);
    if (ids.length == 0) return;
    JSONObject p, s = null;
    JSONArray L = null;
    String non = c.getString(R.string.non), pa = "";
    try { p = new JSONObject(Kof.prefs(c).getString("widget", "{}")); } catch (org.json.JSONException e) { p = new JSONObject(); }
    try {
      String v = Kof.get(c, "seve");
      JSONArray S = v == null ? new JSONArray() : new JSONArray(v);
      for (int i = 0; i < S.length(); i++) if (s == null || S.getJSONObject(i).optString("id").equals(p.optString("id"))) s = S.getJSONObject(i);
      if (s == null) pa = Avi.t(p, "louvri");
      else {
        non = s.optString("name", non);
        JSONObject r = Rezo.api(s.put("lang", p.optString("lang", "ht")), "GET", "/channels", null, 7000);
        if (r.getInt("s") == 200) L = new JSONArray(r.getString("b")); else pa = Avi.t(p, "pa");
      }
    } catch (Exception e) { pa = Avi.t(p, "pa"); }
    AppWidgetManager m = AppWidgetManager.getInstance(c);
    for (int id : ids) m.updateAppWidget(id, view(c, p, s, L, non, pa, m.getAppWidgetOptions(id)));
  }

  private static RemoteViews view(Context c, JSONObject p, JSONObject s, JSONArray L, String non, String pa, Bundle o) {
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
    NumberFormat f = NumberFormat.getIntegerInstance(Locale.FRANCE);
    String home = s == null ? "/" : "/" + s.optString("id") + "/ch";
    int tv = 0, rd = 0, ntv = 0, nrd = 0;
    for (int i = 0; L != null && i < L.length(); i++) {
      JSONObject k = L.optJSONObject(i);
      if (k.optString("type").equals("tv")) { ntv++; tv += k.optInt("viewers"); } else { nrd++; rd += k.optInt("viewers"); }
    }
    v.setTextViewText(R.id.w_non, non);
    v.setTextViewText(R.id.w_le, L == null ? "" : DateFormat.getTimeFormat(c).format(new Date()));
    v.setViewVisibility(R.id.w_chif, L == null ? View.GONE : View.VISIBLE);
    v.setViewVisibility(R.id.w_tv, ntv > 0 ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.w_rd, nrd > 0 ? View.VISIBLE : View.GONE);
    v.setTextViewText(R.id.w_tvn, f.format(tv)); v.setTextViewText(R.id.w_tvt, Avi.t(p, "gade"));
    v.setTextViewText(R.id.w_rdn, f.format(rd)); v.setTextViewText(R.id.w_rdt, Avi.t(p, "koute"));
    v.setOnClickPendingIntent(R.id.w, Avi.tap(c, home));
    v.setContentDescription(R.id.w_anko, Avi.t(p, "ankò"));
    v.setOnClickPendingIntent(R.id.w_anko, PendingIntent.getBroadcast(c, 0, new Intent(c, Widget.class).setAction(ANKO), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    v.removeAllViews(R.id.w_lis);
    if (L == null) { v.addView(R.id.w_lis, row(c, R.drawable.p_er, pa, "", home)); return v; }
    // Chèn ki gen pwoblèm anvan. Si pa gen plas pou tout, premye liy lan di si tout bagay mache.
    int room = Math.max(1, (o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110) - 130) / 26 + 1), bad = 0, n = 0;
    for (int i = 0; i < L.length(); i++) if (bad(L.optJSONObject(i))) bad++;
    if (room < L.length() && bad == 0) { v.addView(R.id.w_lis, row(c, R.drawable.p_ok, Avi.t(p, "bon"), "", home)); return v; }
    for (int turn = 0; turn < 2; turn++) for (int i = 0; i < L.length() && n < room; i++) {
      JSONObject k = L.optJSONObject(i);
      String st = k.optString("status");
      if (bad(k) != (turn == 0)) continue;
      n++;
      v.addView(R.id.w_lis, row(c, bad(k) ? R.drawable.p_er : st.equals("off") ? R.drawable.p_mou : R.drawable.p_ok, k.optString("name"), bad(k) ? Avi.t(p, "pwoblem") : st.equals("live") ? Avi.t(p, "dirèk") : st.equals("off") ? Avi.t(p, "etenn") : f.format(k.optInt("viewers")), home + "/" + k.optInt("id")));
    }
    return v;
  }
  private static boolean bad(JSONObject k) { String s = k.optString("status"); return s.equals("down") || s.equals("empty"); }
  private static RemoteViews row(Context c, int dot, String name, String eta, String to) {
    RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.w_ran);
    r.setImageViewResource(R.id.r_pwen, dot);
    r.setTextViewText(R.id.r_non, name);
    r.setTextViewText(R.id.r_eta, eta);
    r.setOnClickPendingIntent(R.id.r_non, Avi.tap(c, to));
    return r;
  }
}
