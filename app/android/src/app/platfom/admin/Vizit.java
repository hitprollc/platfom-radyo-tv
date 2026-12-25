package app.platfom.admin;

import android.app.job.JobParameters;
import android.app.job.JobService;
import org.json.JSONArray;
import org.json.JSONObject;

/** Alèt chak 15 minit: Android reveye app la, li gade sa ki pase depi dènye fwa a, epi li dòmi ankò. */
public final class Vizit extends JobService {
  private volatile Thread f;
  @Override public boolean onStartJob(JobParameters j) {
    f = new Thread(() -> {
      Widget.refresh(this);
      if (j.getJobId() == Widget.JOB) { jobFinished(j, false); return; }
      JSONObject p = Kof.plan(this);
      JSONArray L = p.optJSONArray("L");
      for (int i = 0; L != null && i < L.length() && !Thread.interrupted(); i++) one(p, L.optJSONObject(i));
      jobFinished(j, false);
    });
    f.start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters j) { if (f != null) f.interrupt(); return true; }

  private void one(JSONObject p, JSONObject s) {
    String k = "pa-" + s.optString("id");
    boolean said = Kof.prefs(this).getBoolean(k, false);
    for (int n = 0; ; n++) try {
      long last = Avi.last(this, s);
      JSONObject names = Avi.names(s), r = Rezo.api(s, "GET", "/events/history?types=" + p.optString("types") + "&after=" + Math.max(last, 0), null, 20000);
      if (r.getInt("s") != 200) throw new Avi.Refize(r.getInt("s"));
      JSONArray E = new JSONArray(r.getString("b"));
      for (int i = last < 0 ? E.length() : 0; i < E.length(); i++) Avi.event(this, p, s, E.getJSONObject(i), names);
      Avi.last(this, s, E.length() > 0 ? E.getJSONObject(E.length() - 1).getLong("id") : Math.max(last, 0));
      if (said) { Avi.server(this, p, s, "reponn"); Kof.prefs(this).edit().remove(k).apply(); }
      return;
    } catch (Exception e) {
      if (e instanceof Avi.Refize && ((Avi.Refize) e).http < 500 || Rezo.lot(e) != null) { if (!said) { Avi.server(this, p, s, "kle"); Kof.prefs(this).edit().putBoolean(k, true).apply(); } return; }
      if (n < 1) { try { Thread.sleep(20000); } catch (InterruptedException x) { return; } continue; }
      if (!said && Avi.online(this)) { Avi.server(this, p, s, "pa"); Kof.prefs(this).edit().putBoolean(k, true).apply(); }
      return;
    }
  }
}
