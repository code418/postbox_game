package com.code418.postbox_game

import android.content.Context
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerClient.InstallReferrerResponse
import com.android.installreferrer.api.InstallReferrerStateListener
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Reads the Play Store link this app was installed from, which carries the
 * invite code when the player came from an invite page (web/invite.html).
 * Answers lib/services/install_referrer.dart, which asks once per install.
 */
class InstallReferrerChannel : FlutterPlugin, MethodChannel.MethodCallHandler {

    companion object {
        const val CHANNEL = "postbox_game/install_referrer"
        const val METHOD = "getInstallReferrer"

        /**
         * The code Dart switches on when Play answers [response]. "unsupported"
         * will never change on this device, so Dart stops asking; anything else
         * is worth another try next launch.
         */
        fun errorCode(response: Int): String = when (response) {
            InstallReferrerResponse.FEATURE_NOT_SUPPORTED,
            InstallReferrerResponse.DEVELOPER_ERROR,
            InstallReferrerResponse.PERMISSION_ERROR,
            -> "unsupported"
            else -> "unavailable"
        }
    }

    private var channel: MethodChannel? = null
    private var context: Context? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        context = binding.applicationContext
        channel = MethodChannel(binding.binaryMessenger, CHANNEL).also {
            it.setMethodCallHandler(this)
        }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        channel?.setMethodCallHandler(null)
        channel = null
        context = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val appContext = context
        when {
            call.method != METHOD -> result.notImplemented()
            appContext == null -> result.error("unavailable", "Detached from the engine", null)
            else -> read(InstallReferrerClient.newBuilder(appContext).build(), result)
        }
    }

    private fun read(client: InstallReferrerClient, result: MethodChannel.Result) {
        // Play can drop the connection after it has answered, and a channel
        // result may only be used once.
        var answered = false
        fun answer(reply: () -> Unit) {
            if (answered) return
            answered = true
            reply()
            try {
                client.endConnection()
            } catch (_: RuntimeException) {
                // Already disconnected.
            }
        }
        try {
            client.startConnection(object : InstallReferrerStateListener {
                override fun onInstallReferrerSetupFinished(responseCode: Int) {
                    if (responseCode != InstallReferrerResponse.OK) {
                        answer { result.error(errorCode(responseCode), "Play answered $responseCode", null) }
                        return
                    }
                    try {
                        val details = client.installReferrer
                        val reply = mapOf(
                            "referrer" to details.installReferrer,
                            "installBeginSeconds" to details.installBeginTimestampSeconds,
                        )
                        answer { result.success(reply) }
                    } catch (e: Exception) { // RemoteException, or a dead binder
                        answer { result.error("unavailable", e.toString(), null) }
                    }
                }

                override fun onInstallReferrerServiceDisconnected() =
                    answer { result.error("unavailable", "Play disconnected", null) }
            })
        } catch (e: RuntimeException) { // e.g. SecurityException from the bind
            answer { result.error("unavailable", e.toString(), null) }
        }
    }
}
