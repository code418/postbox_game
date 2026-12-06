// The legacy Google Sign-In API is deprecated in favour of Credential Manager,
// which is exactly what this file exists to avoid on a watch (see below).
@file:Suppress("DEPRECATION")

package com.code418.postbox_game

import android.content.Intent
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.embedding.engine.plugins.activity.ActivityAware
import io.flutter.embedding.engine.plugins.activity.ActivityPluginBinding
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.PluginRegistry

/**
 * Google sign-in for the Wear OS watch, through the legacy Google Sign-In API.
 * Answers lib/services/google_id_token_channel.dart.
 *
 * Not Credential Manager, which google_sign_in 7 and Google's docs both use:
 * on a Wear OS 5 emulator with Play services 26.46.33, every Credential Manager
 * Google sign-in crashes Play services at the step that hands over the token.
 * Its picker launches the phone-only `AssistedSignInActivity`, and a watch
 * only has `WearAssistedSignInActivity`. That happened for every option tried:
 * new and returning accounts, auto-select, and the button flow (which shows an
 * empty "Sign-in Options" page instead). This API opens Play services' own
 * `SignInActivity`, which signed the same account in there (December 2026).
 *
 * Registered for every flavour by [MainActivity]; only the watch calls it.
 */
class GoogleIdTokenChannel :
    FlutterPlugin,
    ActivityAware,
    MethodChannel.MethodCallHandler,
    PluginRegistry.ActivityResultListener {

    companion object {
        const val CHANNEL = "postbox_game/google_id_token"
        const val METHOD = "getGoogleIdToken"
        const val SIGN_OUT = "signOut"

        /** Identifies our sign-in among the activity results Flutter routes. */
        const val REQUEST_CODE = 0x6F1D

        /** An ID token for [serverClientId] (the Firebase web client), with email. */
        fun signInOptions(serverClientId: String): GoogleSignInOptions =
            GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                .requestIdToken(serverClientId)
                .requestEmail()
                .build()

        /** The code Dart switches on when sign-in fails with [statusCode]. */
        fun errorCode(statusCode: Int): String = when (statusCode) {
            GoogleSignInStatusCodes.SIGN_IN_CANCELLED,
            CommonStatusCodes.CANCELED,
            -> "canceled"
            GoogleSignInStatusCodes.SIGN_IN_CURRENTLY_IN_PROGRESS,
            CommonStatusCodes.INTERRUPTED,
            -> "interrupted"
            CommonStatusCodes.DEVELOPER_ERROR -> "provider_configuration"
            else -> "unknown"
        }
    }

    private var channel: MethodChannel? = null
    private var activityBinding: ActivityPluginBinding? = null

    /** The Dart call waiting for the sign-in activity's result. */
    private var pending: MethodChannel.Result? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        channel = MethodChannel(binding.binaryMessenger, CHANNEL).also {
            it.setMethodCallHandler(this)
        }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        channel?.setMethodCallHandler(null)
        channel = null
    }

    override fun onAttachedToActivity(binding: ActivityPluginBinding) {
        activityBinding = binding
        binding.addActivityResultListener(this)
    }

    override fun onDetachedFromActivity() {
        activityBinding?.removeActivityResultListener(this)
        activityBinding = null
    }

    override fun onReattachedToActivityForConfigChanges(binding: ActivityPluginBinding) =
        onAttachedToActivity(binding)

    override fun onDetachedFromActivityForConfigChanges() = onDetachedFromActivity()

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val activity = activityBinding?.activity
        when (call.method) {
            METHOD -> {
                val serverClientId = call.argument<String>("serverClientId")
                when {
                    serverClientId.isNullOrEmpty() ->
                        result.error("bad_args", "serverClientId is required", null)
                    activity == null -> result.error("unknown", "No activity to sign in from", null)
                    pending != null ->
                        result.error("interrupted", "A Google sign-in is already open", null)
                    else -> {
                        pending = result
                        val client = GoogleSignIn.getClient(activity, signInOptions(serverClientId))
                        activity.startActivityForResult(client.signInIntent, REQUEST_CODE)
                    }
                }
            }
            SIGN_OUT -> {
                if (activity == null) {
                    result.error("unknown", "No activity to sign out from", null)
                    return
                }
                GoogleSignIn.getClient(activity, GoogleSignInOptions.DEFAULT_SIGN_IN)
                    .signOut()
                    .addOnCompleteListener { result.success(it.isSuccessful) }
            }
            else -> result.notImplemented()
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        if (requestCode != REQUEST_CODE) return false
        val reply = pending ?: return true
        pending = null
        try {
            val account = GoogleSignIn.getSignedInAccountFromIntent(data)
                .getResult(ApiException::class.java)
            reply.success(mapOf("idToken" to account.idToken))
        } catch (e: ApiException) {
            val status = e.statusCode
            reply.error(
                errorCode(status),
                "$status ${GoogleSignInStatusCodes.getStatusCodeString(status)}",
                status,
            )
        } catch (e: RuntimeException) {
            reply.error("unknown", e.toString(), null)
        }
        return true
    }
}
