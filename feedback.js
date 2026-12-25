import * as ZRenderLib from "../ZRenderLib/index"
import * as Variables from "./variables"
import * as Utils from "./utils"

const insetSpacing = 1
const doubleInsetSpacing = insetSpacing * 2
const boxPadding = 10
const titleHeight = 24
const buttonWidth = 50
const buttonHeight = 14
const maxFeedbackLength = 2000
export const feedbackTitle = "Report Bugs and Feedback"

export class FeedbackBox {
    isOpen = false
    isSending = false
    statusText = ""
    statusColor = ZRenderLib.WHITE

    constructor(onSubmit) {
        this.onSubmit = onSubmit
        this.textArea = new Utils.TextArea("Describe your feedback or the bug...", maxFeedbackLength)
        register("guiKey", (char, keyCode, gui, event) => {
            if (!this.isOpen || keyCode != ZKeys.getKeyCode("KEY_ESCAPE")) return
            cancel(event)
            this.close()
        })
    }
    open() {
        this.isOpen = true
        if (!this.isSending) {
            this.statusText = ""
        }
    }
    close() {
        this.isOpen = false
        this.textArea.isActive = false
    }
    scroll(direction) {
        this.textArea.scroll(direction)
    }
    submit() {
        const feedbackText = this.textArea.text.trim()
        if (!feedbackText || this.isSending) return
        this.isSending = true
        this.textArea.lock()
        this.setStatus("Sending...", Variables.globalColors.secondaryText)
        this.onSubmit(
            feedbackText,
            () => {
                this.textArea.clear()
                this.finishSending("Sent, thank you!", ZRenderLib.GREEN)
            },
            () => {
                this.finishSending("Failed to send, try again.", ZRenderLib.RED)
            },
        )
    }
    finishSending(statusText, statusColor) {
        this.setStatus(statusText, statusColor)
        this.textArea.unlock()
        this.isSending = false
    }
    setStatus(statusText, statusColor) {
        this.statusText = statusText
        this.statusColor = statusColor
    }
    drawButton(drawContext, mx, my, x, y, text, isEnabled) {
        const colors = Variables.globalColors
        let buttonColor = isEnabled ? colors.primary : colors.dark
        let textColor = isEnabled ? colors.text : colors.secondaryText
        let isClicked = false
        if (isEnabled && Utils.isMouseover(mx, my, x, y, buttonWidth, buttonHeight)) {
            buttonColor = colors.light
            textColor = ZRenderLib.YELLOW
            isClicked = Utils.isElementClicked(`feedback-${text}`)
        }
        ZRenderLib.drawRoundedRect(drawContext, x - insetSpacing, y - insetSpacing, buttonWidth + doubleInsetSpacing, buttonHeight + doubleInsetSpacing, 4, colors.tertiary)
        ZRenderLib.drawRoundedRect(drawContext, x, y, buttonWidth, buttonHeight, 3, buttonColor)
        ZRenderLib.drawGUIString(drawContext, text, x + (buttonWidth - ZRenderLib.getStringWidth(text)) / 2, y + 3, textColor, 1, false, Variables.globalConfig.globalTextShadow, 512)
        return isClicked
    }
    draw(drawContext, mx, my) {
        const colors = Variables.globalColors
        const textShadow = Variables.globalConfig.globalTextShadow
        const screenSize = ZRenderLib.getScreenSize()
        const width = Math.min(320, Math.floor(screenSize.width) - 20)
        const height = Math.min(200, Math.floor(screenSize.height) - 20)
        const x = Math.round((screenSize.width - width) / 2)
        const y = Math.round((screenSize.height - height) / 2)

        ZRenderLib.drawRectRGBA(drawContext, 0, 0, screenSize.width, screenSize.height, 0, 0, 0, 150)
        Utils.drawRoundOutline(drawContext, x, y, width, height, colors.primary, colors.secondary, 8)

        ZRenderLib.drawGUIString(drawContext, feedbackTitle, x + (width - ZRenderLib.getStringWidth(feedbackTitle)) / 2, y + 8, colors.text, 1, false, textShadow, 512)

        const buttonY = y + height - boxPadding - buttonHeight
        const sendButtonX = x + width - boxPadding - buttonWidth
        const closeButtonX = sendButtonX - buttonWidth - 6
        const textAreaY = y + titleHeight
        this.textArea.draw(drawContext, mx, my, x + boxPadding, textAreaY, width - boxPadding * 2, buttonY - 8 - textAreaY)

        let footerText = `${this.textArea.text.length}/${maxFeedbackLength}`
        let footerColor = colors.secondaryText
        if (this.statusText && !this.textArea.isActive) {
            footerText = this.statusText
            footerColor = this.statusColor
        }
        ZRenderLib.drawGUIString(drawContext, footerText, x + boxPadding, buttonY + 3, footerColor, 1, false, textShadow, 512)

        if (this.drawButton(drawContext, mx, my, closeButtonX, buttonY, "Close", true)) {
            this.close()
        }
        const canSend = !this.isSending && this.textArea.text.trim() != ""
        if (this.drawButton(drawContext, mx, my, sendButtonX, buttonY, "Send", canSend)) {
            this.submit()
        }
        if (!Utils.isMouseover(mx, my, x, y, width, height) && Utils.isElementClicked("feedback-outside")) {
            this.close()
        }
    }
}
