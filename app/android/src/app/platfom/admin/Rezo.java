package app.platfom.admin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Iterator;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONObject;

/** Demann sou sèvè yo. Yon sèvè ki gen pwòp sètifika pa l aksepte sèlman si anprent lan se egzakteman sa moun nan te konfime a. */
final class Rezo {
  static final int MAX = 32 << 20;

  /** Sètifika a pa menm ak sa ki te konfime a. */
  static final class Lot extends CertificateException {
    final String print;
    Lot(String p) { super("print " + p); print = p; }
  }

  static String print(X509Certificate c) throws CertificateException {
    try {
      StringBuilder s = new StringBuilder();
      for (byte b : MessageDigest.getInstance("SHA-256").digest(c.getEncoded())) s.append(String.format("%02x", b));
      return s.toString();
    } catch (java.security.NoSuchAlgorithmException e) { throw new CertificateException(e); }
  }

  /** Aksepte yon sèl sètifika: sa ki gen anprent `pin` lan. Ak yon `pin` vid li refize tout, men li di ki anprent li wè. */
  private static SSLContext only(String pin) throws IOException {
    try {
      SSLContext c = SSLContext.getInstance("TLS");
      c.init(null, new TrustManager[] { new X509TrustManager() {
        @Override public void checkClientTrusted(X509Certificate[] ch, String a) throws CertificateException { throw new CertificateException("non"); }
        @Override public void checkServerTrusted(X509Certificate[] ch, String a) throws CertificateException {
          String p = print(ch[0]);
          if (pin.isEmpty() || !MessageDigest.isEqual(p.getBytes(StandardCharsets.US_ASCII), pin.getBytes(StandardCharsets.US_ASCII))) throw new Lot(p);
        }
        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
      } }, null);
      return c;
    } catch (java.security.GeneralSecurityException e) { throw new IOException(e); }
  }

  static HttpURLConnection open(String url, String pin, int ms) throws IOException {
    URL u = new URL(url);
    if (!u.getProtocol().equals("http") && !u.getProtocol().equals("https")) throw new IOException("protocol");
    HttpURLConnection c = (HttpURLConnection) u.openConnection();
    c.setConnectTimeout(Math.min(ms, 12000));
    c.setReadTimeout(ms);
    c.setInstanceFollowRedirects(false);
    c.setUseCaches(false);
    if (c instanceof HttpsURLConnection && pin != null && !pin.isEmpty()) {
      ((HttpsURLConnection) c).setSSLSocketFactory(only(pin).getSocketFactory());
      // Anprent lan deja pwouve se bon sèvè a: non ki nan sètifika a pa ajoute anyen.
      ((HttpsURLConnection) c).setHostnameVerifier((h, s) -> true);
    }
    return c;
  }

  static byte[] all(InputStream in, int max) throws IOException {
    if (in == null) return new byte[0];
    try (InputStream i = in) {
      ByteArrayOutputStream o = new ByteArrayOutputStream();
      byte[] b = new byte[16384];
      for (int n; (n = i.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > max) throw new IOException("twò gwo"); }
      return o.toByteArray();
    }
  }

  static JSONObject send(String url, String method, JSONObject headers, String body, String pin, int ms) throws Exception { return send(url, method, headers, body == null ? null : body.getBytes(StandardCharsets.UTF_8), pin, ms); }
  static JSONObject send(String url, String method, JSONObject headers, byte[] body, String pin, int ms) throws Exception {
    HttpURLConnection c = open(url, pin, ms);
    try {
      c.setRequestMethod(method);
      if (headers != null) for (Iterator<String> i = headers.keys(); i.hasNext(); ) { String k = i.next(); c.setRequestProperty(k, headers.getString(k)); }
      if (body != null) {
        c.setDoOutput(true);
        c.setFixedLengthStreamingMode(body.length);
        c.getOutputStream().write(body);
      }
      int s = c.getResponseCode();
      return new JSONObject().put("s", s).put("b", new String(all(s >= 400 ? c.getErrorStream() : c.getInputStream(), MAX), StandardCharsets.UTF_8));
    } finally { c.disconnect(); }
  }

  static JSONObject api(JSONObject s, String method, String path, String body, int ms) throws Exception {
    return send(s.getString("url") + "/api/v1" + path, method, new JSONObject().put("authorization", "Bearer " + s.getString("key")).put("content-type", "application/json").put("x-lang", s.optString("lang", "ht")), body, s.optString("pin"), ms);
  }

  /** Anprent sètifika ki te lakòz erè a, si se sa. */
  static String lot(Throwable e) {
    for (int n = 0; e != null && n < 12; e = e.getCause(), n++) if (e instanceof Lot) return ((Lot) e).print;
    return null;
  }

  /** Gade ki sètifika sèvè a genyen. Pa gen okenn kle ki pase isit la. */
  static JSONObject probe(String url) throws Exception {
    HttpURLConnection c = open(url + "/api/v1", "", 9000);
    try { c.getResponseCode(); return new JSONObject().put("ok", true); }
    catch (SSLException e) {
      HttpsURLConnection d = (HttpsURLConnection) open(url + "/api/v1", "", 9000);
      d.setSSLSocketFactory(only("").getSocketFactory());
      try { d.getResponseCode(); }
      catch (IOException x) { String p = lot(x); if (p != null) return new JSONObject().put("ok", false).put("print", p); }
      finally { d.disconnect(); }
      throw e;
    } finally { c.disconnect(); }
  }
}
