const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_CLASS = '.mnolistener.MnoNotificationListenerService';

const buildListenerServiceKt = (pkg) => `package ${pkg}.mnolistener

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

class MnoNotificationListenerService : NotificationListenerService() {

  companion object {
    const val PREFS_NAME = "just_budget_mno_queue"
    const val KEY_QUEUE = "pending_notifications"
    const val MAX_ITEMS = 100

    private val MNO_KEYWORDS = listOf(
      "tzs", "tsh", "confirmed.", "selcom", "halopesa", "mixx",
      "crdb", "umepokea", "umetuma", "umelipa", "umewekewa",
      "umeweka", "malipo", "salio", "m-pesa", "mpesa", "airtel"
    )

    @Volatile
    var onCapturedCallback: ((String) -> Unit)? = null
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (pkg == applicationContext.packageName) return
    if (sbn.isOngoing) return

    val extras = sbn.notification?.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim()
    val plainText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim()
    val body = if (!bigText.isNullOrEmpty()) bigText else (plainText ?: "")

    if (body.length < 15) return

    val combinedLower = "$title $body".lowercase()
    if (
      combinedLower.contains("enter code") ||
      combinedLower.contains("do not share this code") ||
      combinedLower.contains("to verify your")
    ) {
      return
    }

    val matchesMno = MNO_KEYWORDS.any { combinedLower.contains(it) }
    if (!matchesMno) return

    try {
      val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val existingRaw = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
      val arr = JSONArray(existingRaw)
      val now = System.currentTimeMillis()

      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val prevText = obj.optString("text", "")
        val prevTs = obj.optLong("timestamp", 0L)
        if (prevText == body && kotlin.math.abs(now - prevTs) < 60_000L) {
          return
        }
      }

      val item = JSONObject().apply {
        put("id", "notif-\${now}-\${(100..999).random()}")
        put("packageName", pkg)
        put("title", title)
        put("text", body)
        put("timestamp", now)
      }

      val nextArr = JSONArray()
      nextArr.put(item)
      val keepCount = kotlin.math.min(arr.length(), MAX_ITEMS - 1)
      for (i in 0 until keepCount) {
        nextArr.put(arr.get(i))
      }

      prefs.edit().putString(KEY_QUEUE, nextArr.toString()).apply()
      onCapturedCallback?.invoke(item.toString())
    } catch (_: Exception) {
    }
  }
}
`;

const buildModuleKt = (pkg) => `package ${pkg}.mnolistener

import android.content.Context
import android.content.Intent
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONArray

class MnoNotificationModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  init {
    MnoNotificationListenerService.onCapturedCallback = { payloadJson ->
      try {
        if (reactContext.hasActiveReactInstance()) {
          reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("onMnoNotificationCaptured", payloadJson)
        }
      } catch (_: Exception) {
      }
    }
  }

  override fun getName(): String = "MnoNotificationModule"

  @ReactMethod
  fun isPermissionGranted(promise: Promise) {
    try {
      val enabled = Settings.Secure.getString(
        reactContext.contentResolver,
        "enabled_notification_listeners"
      ) ?: ""
      promise.resolve(enabled.contains(reactContext.packageName))
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun openNotificationAccessSettings() {
    try {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
    } catch (_: Exception) {
    }
  }

  @ReactMethod
  fun getPendingNotifications(promise: Promise) {
    try {
      val prefs = reactContext.getSharedPreferences(
        MnoNotificationListenerService.PREFS_NAME,
        Context.MODE_PRIVATE
      )
      val raw = prefs.getString(MnoNotificationListenerService.KEY_QUEUE, "[]") ?: "[]"
      promise.resolve(raw)
    } catch (e: Exception) {
      promise.resolve("[]")
    }
  }

  @ReactMethod
  fun removePendingNotification(id: String, promise: Promise) {
    try {
      val prefs = reactContext.getSharedPreferences(
        MnoNotificationListenerService.PREFS_NAME,
        Context.MODE_PRIVATE
      )
      val raw = prefs.getString(MnoNotificationListenerService.KEY_QUEUE, "[]") ?: "[]"
      val arr = JSONArray(raw)
      val next = JSONArray()
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        if (obj.optString("id") != id) {
          next.put(obj)
        }
      }
      prefs.edit().putString(MnoNotificationListenerService.KEY_QUEUE, next.toString()).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun clearPendingNotifications(promise: Promise) {
    try {
      val prefs = reactContext.getSharedPreferences(
        MnoNotificationListenerService.PREFS_NAME,
        Context.MODE_PRIVATE
      )
      prefs.edit().putString(MnoNotificationListenerService.KEY_QUEUE, "[]").apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }
}
`;

const buildPackageKt = (pkg) => `package ${pkg}.mnolistener

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class MnoNotificationPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(MnoNotificationModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;

const withMnoNotificationListener = (config) => {
  const pkg = config.android?.package || 'com.anonymous.justbudget';

  // 1. Add <service> to AndroidManifest.xml
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      const alreadyExists = app.service.some((s) => s.$?.['android:name'] === SERVICE_CLASS);
      if (!alreadyExists) {
        app.service.push({
          $: {
            'android:name': SERVICE_CLASS,
            'android:label': 'Just Budget SMS Capture',
            'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
            'android:exported': 'true',
          },
          'intent-filter': [
            {
              action: [
                {
                  $: {
                    'android:name': 'android.service.notification.NotificationListenerService',
                  },
                },
              ],
            },
          ],
        });
      }
    }
    return cfg;
  });

  // 2. Write Kotlin source files into android/app/src/main/java/<pkg>/mnolistener/
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const pkgPath = pkg.replace(/\./g, '/');
      const targetDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        pkgPath,
        'mnolistener'
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'MnoNotificationListenerService.kt'), buildListenerServiceKt(pkg));
      fs.writeFileSync(path.join(targetDir, 'MnoNotificationModule.kt'), buildModuleKt(pkg));
      fs.writeFileSync(path.join(targetDir, 'MnoNotificationPackage.kt'), buildPackageKt(pkg));
      return cfg;
    },
  ]);

  // 3. Register MnoNotificationPackage in MainApplication.kt
  config = withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    const importLine = `import ${pkg}.mnolistener.MnoNotificationPackage`;
    if (!src.includes(importLine)) {
      src = src.replace(
        'import expo.modules.ExpoReactHostFactory',
        `import expo.modules.ExpoReactHostFactory\n${importLine}`
      );
    }
    if (!src.includes('add(MnoNotificationPackage())')) {
      src = src.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n          add(MnoNotificationPackage())'
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  return config;
};

module.exports = withMnoNotificationListener;
