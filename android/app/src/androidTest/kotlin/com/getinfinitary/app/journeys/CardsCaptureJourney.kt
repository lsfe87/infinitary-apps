package com.getinfinitary.app.journeys

import android.media.AudioManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import com.getinfinitary.kit.PhoneMessages
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The `cards-capture` part (scripts/android-test-plan.ts), what the iPhone's `testCardCapture` checks. The captain's ask
 * (INF-17658): "is the card body content able to make use of camera and microphone? (i want them to be able to do so" and
 * "similar to how a browser exposes those to a normal website, following web standard".
 *
 * Data: the disposable home's three capture cards, whose code is standard web code that a website and the desktop's card
 * run unchanged (tests/helpers/phoneCapture.ts), over the emulator's own drawn camera and its microphone, which hears
 * nothing. A real camera or microphone and the device's lock are left to a person with a device.
 * Completion: nothing opens before Allow and Android's own question; the card draws the pictures and records the sound;
 * Stop, a ringing phone, the page behind the app, another tab and a revised card each end it, and nothing but a press
 * starts it again; a call takes the microphone and leaves the camera; what a card heard leaves only from a press; and a
 * card's own Play plays.
 */
@RunWith(AndroidJUnit4::class)
class CardsCaptureJourney : CardBodyJourney() {
    // One test: the join link works once, so every step reads the one home the first step joined.
    @Test fun cardUsesTheCameraAndMicrophone() {
        launchFresh()
        join()
        val cards = home("capture-cards")
        val (game, sender, player) = listOf("game", "sender", "player").map(cards::getString)
        showCard(game)
        says("ready: yes")

        // Refused, the card hears a website's own error; Allow opens nothing until Android has its answer too.
        start()
        picture("capture-asks")
        tap(NOT_NOW)
        says("start: NotAllowedError")
        assertTrue("The row stayed after Not now\n${dump()}", waitForGone(ALLOW))
        // Not now stands until the card is opened again.
        showCard(player)
        showCard(game)
        start()
        tap(ALLOW)
        repeat(2) { requireVisible(By.res(SYSTEM_ALLOW), "Android's question for each device", 20_000).tapWhenStill() }
        on(PhoneMessages.`captureOnBoth`())
        for (fact in listOf("start: audio live, video live", "camera permission: granted", "canvas: drawn", "sound starts: running", "recorder: recorded", "checks: done"))
            says(fact)
        CardNodes.toTop(device)
        picture("capture-on")
        tap(STOP)
        over()

        // Allowed once by Android, the card still asks each time; another tab, a ringing phone, the app left and a revision
        // each end it.
        again()
        tab("tasks")
        tab("home")
        over()
        again()
        ring(true)
        over()
        ring(false)
        again()
        device.pressHome()
        waitForStop()
        bringBack()
        over()
        again()
        home("capture-revise-card")
        says("Second round.")
        over(told = false)

        // A call has the microphone while it lasts, and only a press gives it back.
        again()
        home("call-voice-picked")
        tap(By.res("call-start"))
        on(PhoneMessages.`captureCallBoth`())
        picture("capture-call")
        tap(By.res("call-end"))
        on(PhoneMessages.`captureFreeBoth`())
        tap(By.res("capture-microphone"))
        on(PhoneMessages.`captureOnBoth`())
        tap(STOP)

        // The card's own code sends nothing it heard; a press on its button does.
        showCard(sender)
        press("Start listening")
        tap(ALLOW)
        says("alone refused")
        assertEquals("What the card heard left with no press", 0, calls())
        tap(STOP)

        showCard(player)
        says("sound before a press: held")
        says("sound in a frame it makes: held")
        press("Play the clip")
        says("sound: running")
        says("video: playing")

        showCard(sender)
        press("Send what it heard")
        assertTrue("The choice never closed the card\n${dump()}", waitForGone(By.res("card-title").text(sender), 15_000))
        assertEquals("The press sends the card's choice", 1, calls())
    }

    /** The phone's sound as it stands while a call rings, which the phone's own app sets the same way. */
    private fun ring(rings: Boolean) {
        instrumentation.targetContext.getSystemService(AudioManager::class.java).mode = if (rings) AudioManager.MODE_RINGTONE else AudioManager.MODE_NORMAL
    }

    private fun calls(): Int = home("capture-cards", method = "GET").getJSONArray("calls").length()

    /** Words the shown card's own code drew, which one text of many lines holds. */
    private fun says(words: String) {
        eventually("The card never said $words", 30_000) { bodyTexts().any { words in it } }
    }

    private fun press(name: String) {
        val button = { CardNodes.topmost(instrumentation).firstOrNull { it.className == "Button" && it.label == name && !it.bounds.isEmpty } }
        val bounds = CardNodes.readUntil(15_000) { CardNodes.reveal(device) { button()?.bounds } }
            ?: throw AssertionError("The card never drew $name\n${CardNodes.tree(instrumentation)}")
        device.tapWhenStill(bounds.centerX(), bounds.centerY())
    }

    private fun start() {
        press("Start camera and microphone")
        requireVisible(By.res("capture-words").text(PhoneMessages.`captureAsksBoth`()), "the row that asks")
        requireAbsent(STOP, "Nothing is on before Allow")
    }

    private fun again() {
        start()
        tap(ALLOW)
        on(PhoneMessages.`captureOnBoth`())
    }

    private fun on(words: String) = requireVisible(By.res("capture-words").text(words), "the row saying $words", 20_000)

    private fun over(told: Boolean = true) {
        assertTrue("The row still says it is on\n${dump()}", waitForGone(STOP))
        requireAbsent(By.res("capture-chip"), "The chip outlived the capture")
        if (told) says("video ended")
    }

    private companion object {
        val ALLOW = By.res("capture-allow")
        val NOT_NOW = By.res("capture-not-now")
        val STOP = By.res("capture-stop")
        const val SYSTEM_ALLOW = "com.android.permissioncontroller:id/permission_allow_foreground_only_button"
    }
}
