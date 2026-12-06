// GoogleSignInStatusCodes is deprecated along with the legacy API under test.
@file:Suppress("DEPRECATION")

package com.code418.postbox_game

import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes
import com.google.android.gms.common.api.CommonStatusCodes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GoogleIdTokenChannelTest {

    // Firebase only accepts an ID token minted for its own web OAuth client,
    // and the player's Firebase account should carry their email, as it does
    // when they sign in on the phone.
    @Test
    fun `asks for an ID token for the Firebase web client, with email`() {
        val options = GoogleIdTokenChannel.signInOptions("client-123")

        assertTrue(options.isIdTokenRequested)
        assertEquals("client-123", options.serverClientId)
        assertTrue(options.scopes.map { it.scopeUri }.toString(), options.scopes.any { it.scopeUri == "email" })
    }

    // Dart (lib/services/google_id_token_channel.dart) decides what each code
    // means for the player: cancellations go back to idle, a configuration
    // failure keeps its own advice. A wrong code here mislabels them.
    @Test
    fun `maps Google Sign-In failures to the codes Dart handles`() {
        val cases = listOf(
            GoogleSignInStatusCodes.SIGN_IN_CANCELLED to "canceled",
            CommonStatusCodes.CANCELED to "canceled",
            GoogleSignInStatusCodes.SIGN_IN_CURRENTLY_IN_PROGRESS to "interrupted",
            CommonStatusCodes.INTERRUPTED to "interrupted",
            CommonStatusCodes.DEVELOPER_ERROR to "provider_configuration",
            CommonStatusCodes.NETWORK_ERROR to "unknown",
            GoogleSignInStatusCodes.SIGN_IN_FAILED to "unknown",
        )
        for ((status, code) in cases) {
            assertEquals("status $status", code, GoogleIdTokenChannel.errorCode(status))
        }
    }
}
