package app.platfom.admin;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Kle API yo chifre ak yon kle ki rete nan kòf Android la (Keystore): pa gen okenn app ki ka li l, menm yon kopi disk la. */
final class Kof {
  private static final String A = "platfom";
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("kof", Context.MODE_PRIVATE); }

  private static synchronized SecretKey key() throws Exception {
    KeyStore k = KeyStore.getInstance("AndroidKeyStore");
    k.load(null);
    if (k.getKey(A, null) instanceof SecretKey) return (SecretKey) k.getKey(A, null);
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(A, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
    return g.generateKey();
  }

  static void put(Context c, String name, String v) throws Exception {
    Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
    x.init(Cipher.ENCRYPT_MODE, key());
    byte[] d = x.doFinal(v.getBytes(StandardCharsets.UTF_8)), iv = x.getIV(), o = new byte[iv.length + d.length];
    System.arraycopy(iv, 0, o, 0, iv.length);
    System.arraycopy(d, 0, o, iv.length, d.length);
    if (!prefs(c).edit().putString(name, Base64.encodeToString(o, Base64.NO_WRAP)).commit()) throw new java.io.IOException("disk");
  }

  static String get(Context c, String name) {
    String s = prefs(c).getString(name, null);
    if (s == null) return null;
    try {
      byte[] o = Base64.decode(s, Base64.NO_WRAP);
      Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
      x.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, o, 0, 12));
      return new String(x.doFinal(o, 12, o.length - 12), StandardCharsets.UTF_8);
    } catch (Exception e) { return null; }
  }

  /** Reglaj alèt yo: ki sèvè, ki jan, ak tèks yo nan lang moun nan. */
  static JSONObject plan(Context c) {
    try { String s = get(c, "alet"); return s == null ? new JSONObject().put("mode", "non") : new JSONObject(s); } catch (Exception e) { return new JSONObject(); }
  }
}
