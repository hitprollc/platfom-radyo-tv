package app.platfom.admin;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.KeyguardManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Ekran app la. Paj yo soti nan app la menm (assets), pa sou entènèt. */
public final class Paj extends Activity {
  // .invalid pa janm egziste sou entènèt: tout sa ki soti la se fichye app la.
  private static final String HOST = "app.invalid", HOME = "https://" + HOST + "/app/";
  private static final int FICHYE = 1, KLE = 2, KAMERA = 3, NOTIF = 4;
  private static final Map<String, String> TYPE = new HashMap<>();
  static { TYPE.put("html", "text/html"); TYPE.put("js", "text/javascript"); TYPE.put("css", "text/css"); TYPE.put("png", "image/png"); TYPE.put("webmanifest", "application/manifest+json"); TYPE.put("woff2", "font/woff2"); }

  /** App la devan je moun nan: mesaj ekip la parèt nan chat la, pa bezwen notifikasyon. */
  static volatile boolean devan;

  private final Handler main = new Handler(Looper.getMainLooper());
  private final ExecutorService work = Executors.newCachedThreadPool();
  private final Map<String, String> pins = new ConcurrentHashMap<>();
  private WebView w;
  private FrameLayout root;
  private View full;
  private WebChromeClient.CustomViewCallback fullEnd;
  private boolean pare;
  private String hash;
  private int filId = -1, kleId = -1, alId = -1;
  private JSONObject filA, alA;
  private PermissionRequest cam;
  private int bT, bB;

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    root = new FrameLayout(this);
    w = new WebView(this);
    w.setBackgroundColor(Color.TRANSPARENT);
    root.addView(w, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      root.setOnApplyWindowInsetsListener((v, i) -> {
        // Paj la kouvri tout ekran an, anba ba Android yo tou. Se li ki kite plas la; klavye a li menm pouse paj la.
        Insets x = full != null ? Insets.NONE : i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()), k = full != null ? Insets.NONE : i.getInsets(WindowInsets.Type.ime());
        v.setPadding(x.left, 0, x.right, k.bottom);
        float d = getResources().getDisplayMetrics().density;
        bT = Math.round(x.top / d); bB = k.bottom > 0 ? 0 : Math.round(x.bottom / d);
        bo();
        return WindowInsets.CONSUMED;
      });
    }
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setMediaPlaybackRequiresUserGesture(false);
    // Siyal yon sèvè san HTTPS, apre moun nan fin aksepte avètisman an. Kle a menm pase nan Rezo.java.
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    w.addJavascriptInterface(new Natif(), "Natif");
    w.setWebViewClient(new Kliyan());
    w.setWebChromeClient(new Ekran());
    hash = from(getIntent());
    w.loadUrl(HOME);
  }

  private void bo() { if (pare && full == null) w.evaluateJavascript("__bò(" + bT + "," + bB + ")", null); }
  @Override protected void onResume() { super.onResume(); devan = true; }
  @Override protected void onPause() { devan = false; super.onPause(); }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); hash = from(i); if (pare && hash != null) ale(); }
  private static String from(Intent i) { String d = i != null && "ale".equals(i.getAction()) ? i.getDataString() : null; return d != null && d.matches("app:/[A-Za-z0-9/]*") ? d.substring(4) : null; }
  private void ale() { w.evaluateJavascript("__ale(" + JSONObject.quote(hash) + ")", null); hash = null; }

  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    if (full != null) { fullEnd.onCustomViewHidden(); return; }
    w.evaluateJavascript("globalThis.__bak ? __bak() : false", r -> { if ("true".equals(r)) return; if (w.canGoBack()) w.goBack(); else moveTaskToBack(true); });
  }
  @Override protected void onDestroy() { super.onDestroy(); work.shutdownNow(); root.removeAllViews(); w.destroy(); }

  // ───────────── Repons pou paj la ─────────────
  private void js(int id, boolean ok, String v) { if (id > 0) main.post(() -> { if (!isDestroyed()) w.evaluateJavascript("__natif(" + id + "," + ok + "," + v + ")", null); }); }
  private void ok(int id, Object v) { js(id, true, v == null ? "null" : v.toString()); }
  private void err(int id, Throwable e) {
    JSONObject o = new JSONObject();
    try { String p = Rezo.lot(e); o.put("m", String.valueOf(e.getMessage())).put("kod", p != null ? "sètifika" : e instanceof IOException ? "rezo" : ""); if (p != null) o.put("print", p); } catch (org.json.JSONException x) { /* pa rive */ }
    js(id, false, o.toString());
  }
  private interface Op { Object run() throws Exception; }
  private void bg(int id, Op f) { work.execute(() -> { try { ok(id, f.run()); } catch (Exception e) { err(id, e); } }); }

  /** Sèl paj app la ka rele sa a: WebView la pa janm louvri yon lòt sit. */
  private final class Natif {
    @JavascriptInterface public void call(int id, String what, String json) {
      final JSONObject a;
      try { a = new JSONObject(json); } catch (org.json.JSONException e) { err(id, e); return; }
      switch (what) {
        case "li": bg(id, () -> { String v = Kof.get(Paj.this, "seve"); return new JSONObject().put("v", v == null ? "[]" : v); }); break;
        case "ekri": bg(id, () -> { Kof.put(Paj.this, "seve", a.getString("v")); Widget.refresh(Paj.this); return true; }); break;
        case "demann": bg(id, () -> Rezo.send(a.getString("url"), a.getString("method"), a.optJSONObject("headers"), a.has("body") ? a.getString("body") : null, a.optString("pin"), a.optInt("ms", 15000))); break;
        case "voye": bg(id, () -> Rezo.send(a.getString("url"), a.getString("method"), a.optJSONObject("headers"), Base64.decode(a.getString("b64"), Base64.DEFAULT), a.optString("pin"), a.optInt("ms", 60000))); break;
        case "reveye": main.post(() -> { if (a.optBoolean("on")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); break;
        case "widget": bg(id, () -> { Kof.prefs(Paj.this).edit().putString("widget", a.toString()).apply(); Widget.refresh(Paj.this); return true; }); break;
        case "widget+": bg(id, () -> { AppWidgetManager m = AppWidgetManager.getInstance(Paj.this); return new JSONObject().put("ok", m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(new ComponentName(Paj.this, Widget.class), null, null)); }); break;
        case "sètifika": bg(id, () -> Rezo.probe(a.getString("url"))); break;
        case "enfo": bg(id, () -> { String n = Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME); return new JSONObject().put("non", n == null ? Build.MODEL : n); }); break;
        case "anprent?": bg(id, () -> new JSONObject().put("ok", getSystemService(KeyguardManager.class).isDeviceSecure())); break;
        case "anprent": main.post(() -> kle(id, a.optString("t"))); break;
        case "alèt?": bg(id, () -> new JSONObject().put("mode", Kof.plan(Paj.this).optString("mode", "non"))); break;
        case "alèt": main.post(() -> alet(id, a)); break;
        case "monte": main.post(() -> { filId = id; filA = a; try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, a.optString("kind").equals("imaj") ? new String[] {"image/*"} : new String[] {"video/*", "audio/*"}), FICHYE); } catch (ActivityNotFoundException e) { err(id, e); } }); break;
        case "louvri": main.post(() -> { ale(Uri.parse(a.optString("url"))); ok(id, true); }); break;
        case "pins": pins.clear(); JSONArray L = a.optJSONArray("L"); for (int i = 0; L != null && i < L.length(); i++) { JSONObject s = L.optJSONObject(i); if (!s.optString("pin").isEmpty()) pins.put(Uri.parse(s.optString("url")).getAuthority(), s.optString("pin")); } ok(id, true); break;
        case "tèm": main.post(() -> tem(a.optBoolean("fonse"))); break;
        case "pare": main.post(() -> { pare = true; bo(); if (hash != null) ale(); }); break;
        default: err(id, new IllegalArgumentException(what));
      }
    }
  }

  private void ale(Uri u) { if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return; try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { /* pa gen navigatè */ } }

  @SuppressWarnings("deprecation")
  private void tem(boolean dark) {
    root.setBackgroundColor(dark ? 0xff0b0c0f : 0xfff4f4f2);
    if (Build.VERSION.SDK_INT >= 30) { int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : m, m); }
    else getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }

  // ───────────── Anprent, alèt, fichye ─────────────
  @SuppressWarnings("deprecation")
  private void kle(int id, String t) {
    Intent i = getSystemService(KeyguardManager.class).createConfirmDeviceCredentialIntent(getString(R.string.non), t);
    if (i == null) { ok(id, true); return; } // telefòn nan pa gen okenn kòd
    if (kleId > 0) err(kleId, new IllegalStateException(""));
    kleId = id;
    startActivityForResult(i, KLE);
  }
  private void alet(int id, JSONObject a) {
    if (Build.VERSION.SDK_INT >= 33 && !a.optString("mode").equals("non") && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && alA == null) { alId = id; alA = a; requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTIF); return; }
    work.execute(() -> { try { Kof.put(this, "alet", a.toString()); main.post(() -> { try { Avi.apply(this); js(id, true, "{\"mode\":" + JSONObject.quote(a.optString("mode")) + "}"); } catch (RuntimeException e) { err(id, e); } }); } catch (Exception e) { err(id, e); } });
  }
  @Override public void onRequestPermissionsResult(int k, String[] p, int[] r) {
    boolean yes = r.length > 0;
    for (int x : r) yes &= x == PackageManager.PERMISSION_GRANTED;
    if (k == KAMERA && cam != null) { if (yes) cam.grant(cam.getResources()); else cam.deny(); cam = null; }
    if (k == NOTIF && alA != null) { JSONObject a = alA; int id = alId; if (yes) alet(id, a); else { try { js(id, false, new JSONObject().put("kod", "dwa").put("m", "dwa").toString()); } catch (org.json.JSONException e) { /* pa rive */ } } alA = null; }
  }
  @Override protected void onActivityResult(int k, int r, Intent d) {
    if (k == KLE && kleId > 0) { int id = kleId; kleId = -1; if (r == RESULT_OK) ok(id, true); else err(id, new SecurityException("")); }
    if (k == FICHYE && filId > 0) { int id = filId; JSONObject a = filA; filId = -1; if (r != RESULT_OK || d == null || d.getData() == null) ok(id, null); else bg(id, () -> monte(id, a, d.getData())); }
  }
  private Object monte(int id, JSONObject a, Uri u) throws Exception {
    String name = "fichye";
    long size = -1;
    try (Cursor c = getContentResolver().query(u, new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) { if (c != null && c.moveToFirst()) { if (!c.isNull(0)) name = c.getString(0); if (!c.isNull(1)) size = c.getLong(1); } }
    HttpURLConnection c = Rezo.open(a.getString("url") + (a.getString("url").contains("?") ? "&" : "?") + "name=" + Uri.encode(name), a.optString("pin"), 120000);
    try (InputStream in = getContentResolver().openInputStream(u)) {
      c.setRequestMethod("PUT");
      c.setDoOutput(true);
      c.setRequestProperty("authorization", "Bearer " + a.getString("key"));
      c.setRequestProperty("content-type", "application/octet-stream");
      if (size > 0) c.setFixedLengthStreamingMode(size); else c.setChunkedStreamingMode(1 << 16);
      long n = 0, t = 0;
      byte[] b = new byte[1 << 16];
      try (OutputStream o = c.getOutputStream()) {
        for (int x; (x = in.read(b)) > 0; ) { o.write(b, 0, x); n += x; if (size > 0 && System.currentTimeMillis() - t > 300) { t = System.currentTimeMillis(); js(id, true, "{\"p\":" + (double) n / size + "}"); } }
      }
      int s = c.getResponseCode();
      JSONObject j = new JSONObject(new String(Rezo.all(s >= 400 ? c.getErrorStream() : c.getInputStream(), Rezo.MAX), StandardCharsets.UTF_8));
      if (s >= 300) throw new IllegalStateException(j.optString("error"));
      return j;
    } finally { c.disconnect(); }
  }

  // ───────────── Navigatè a ─────────────
  private final class Kliyan extends WebViewClient {
    private WebResourceResponse out(int s, String type, InputStream in) { Map<String, String> h = new HashMap<>(); h.put("access-control-allow-origin", "*"); h.put("cache-control", "no-cache"); return new WebResourceResponse(type, type.startsWith("text") || type.endsWith("json") ? "utf-8" : null, s, s == 200 ? "OK" : "Error", h, in); }
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
      Uri u = q.getUrl();
      if (HOST.equals(u.getHost())) {
        String p = String.valueOf(u.getPath()).replaceFirst("^/app/", "");
        if (p.isEmpty()) p = "index.html";
        try { String t = TYPE.get(p.substring(p.lastIndexOf('.') + 1)); return out(200, t == null ? "application/octet-stream" : t, getAssets().open("www/" + p)); } catch (IOException e) { return out(404, "text/plain", new ByteArrayInputStream(new byte[0])); }
      }
      // Imaj ak segman TV yon sèvè ki gen pwòp sètifika pa l: menm verifikasyon ak rès app la.
      String pin = u.getAuthority() == null || !"https".equals(u.getScheme()) ? null : pins.get(u.getAuthority());
      if (pin == null || !"GET".equals(q.getMethod()) || String.valueOf(u.getPath()).startsWith("/listen/")) return null;
      try {
        HttpURLConnection c = Rezo.open(u.toString(), pin, 20000);
        int s = c.getResponseCode();
        String t = c.getContentType();
        if (s >= 300 && s < 400) s = 502; // WebView refize yon redireksyon isit la
        return out(s, t == null ? "application/octet-stream" : t.split(";")[0].trim(), s >= 400 ? new ByteArrayInputStream(new byte[0]) : c.getInputStream());
      } catch (IOException e) { return out(502, "text/plain", new ByteArrayInputStream(new byte[0])); }
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) { if (HOST.equals(q.getUrl().getHost())) return false; ale(q.getUrl()); return true; }
    @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
      try {
        String pin = pins.get(Uri.parse(e.getUrl()).getAuthority());
        X509Certificate c;
        if (Build.VERSION.SDK_INT >= 29) c = e.getCertificate().getX509Certificate();
        else c = (X509Certificate) java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(android.net.http.SslCertificate.saveState(e.getCertificate()).getByteArray("x509-certificate")));
        if (pin != null && c != null && pin.equals(Rezo.print(c))) { h.proceed(); return; }
      } catch (Exception x) { /* pa ka verifye: refize */ }
      h.cancel();
    }
    @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
  }
  private final class Ekran extends WebChromeClient {
    @Override public void onPermissionRequest(PermissionRequest r) {
      main.post(() -> {
        // Sèlman paj app la, epi sèlman kamera ak mikwo.
        boolean ours = HOST.equals(r.getOrigin().getHost());
        List<String> need = new ArrayList<>();
        for (String x : r.getResources()) {
          String p = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x) ? Manifest.permission.CAMERA : PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x) ? Manifest.permission.RECORD_AUDIO : null;
          if (p == null) ours = false;
          else if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) need.add(p);
        }
        if (!ours || cam != null) r.deny();
        else if (need.isEmpty()) r.grant(r.getResources());
        else { cam = r; requestPermissions(need.toArray(new String[0]), KAMERA); }
      });
    }
    @Override public void onPermissionRequestCanceled(PermissionRequest r) { main.post(() -> { if (cam == r) cam = null; }); }
    @Override public void onShowCustomView(View v, CustomViewCallback cb) {
      full = v; fullEnd = cb;
      root.addView(v, new FrameLayout.LayoutParams(-1, -1));
      v.setBackgroundColor(Color.BLACK);
      w.setVisibility(View.INVISIBLE);
      if (Build.VERSION.SDK_INT >= 30) { getWindow().getInsetsController().hide(WindowInsets.Type.systemBars()); getWindow().getInsetsController().setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
      root.requestApplyInsets();
    }
    @Override public void onHideCustomView() {
      if (full == null) return;
      ((ViewGroup) full.getParent()).removeView(full);
      full = null;
      w.setVisibility(View.VISIBLE);
      if (Build.VERSION.SDK_INT >= 30) getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
      root.requestApplyInsets();
    }
  }
}
