package com.code418.postbox_game

import com.android.installreferrer.api.InstallReferrerClient.InstallReferrerResponse
import org.junit.Assert.assertEquals
import org.junit.Test

class InstallReferrerChannelTest {

    // Dart gives up for good on "unsupported" and asks again next launch on
    // "unavailable". Swapping them loses invites or asks for ever.
    @Test
    fun `only a passing failure is worth another try`() {
        val cases = listOf(
            InstallReferrerResponse.FEATURE_NOT_SUPPORTED to "unsupported",
            InstallReferrerResponse.DEVELOPER_ERROR to "unsupported",
            InstallReferrerResponse.PERMISSION_ERROR to "unsupported",
            InstallReferrerResponse.SERVICE_UNAVAILABLE to "unavailable",
            InstallReferrerResponse.SERVICE_DISCONNECTED to "unavailable",
        )
        for ((response, code) in cases) {
            assertEquals("response $response", code, InstallReferrerChannel.errorCode(response))
        }
    }
}
