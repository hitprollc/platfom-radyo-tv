package app.platfom.admin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Telefòn nan fèk limen, oswa app la fèk mete ajou: siveyans lan rekòmanse. */
public final class Demare extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) { try { Avi.apply(c); } catch (RuntimeException e) { /* Android refize: l ap rekòmanse lè app la louvri */ } }
}
