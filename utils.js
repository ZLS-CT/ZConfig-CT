import * as ZRenderLib from "../ZRenderLib/index"
import { ChatMessage, StartDelayedCallback, DeleteDelayedCallback, PlaySound } from "ZCore"
import * as Variables from "./variables"

const longestStringCache = new Map()

let currentInventory = null
function OnGUIChanged() {
    currentInventory = null
    StartDelayedCallback("zconfigGUIChangedDelay", 100, () => {
        let newInventoryName = Client.currentGui.getClassName()
        if (newInventoryName == "null") return
        currentInventory = newInventoryName
    })
}
register("guiOpened", () => {
    OnGUIChanged()
})
register("guiClosed", () => {
    OnGUIChanged()
})

export const isLeftMouseButtonClicked = (stopClick = false, reset = false) => {
    let shouldClick = ZKeys.getShouldClickLeft()
    let success = ZKeys.isLeftMouseButtonClicked(stopClick, reset)
    if (success && shouldClick && !stopClick && !reset) {
        PlaySound("minecraft:ui.button.click", 1, 1)
    }
    return success
}

let pressedElementID = null
let isPressReleased = false
export const updatePressedElement = () => {
    if (ZKeys.isLeftMouseButtonDown()) {
        isPressReleased = false
        return
    }
    if (isPressReleased) {
        pressedElementID = null
    }
    isPressReleased = pressedElementID != null
}
export const clearPressedElement = () => {
    pressedElementID = null
    isPressReleased = false
}
export const isClickActive = () => ZKeys.isLeftMouseButtonDown() || isPressReleased
export const isElementClicked = (elementID) => {
    if (ZKeys.isLeftMouseButtonClicked()) {
        pressedElementID = elementID
        return false
    }
    if (!isPressReleased || pressedElementID != elementID) return false
    clearPressedElement()
    PlaySound("minecraft:ui.button.click", 1, 1)
    return true
}

export const getInput = (option, inputName = "default") => Variables.optionInputs.get(option)?.[inputName]
export const setInput = (option, input, inputName = "default") => {
    let inputs = Variables.optionInputs.get(option)
    if (!inputs) {
        inputs = {}
        Variables.optionInputs.put(option, inputs)
        register("gameUnload", () => {
            Variables.optionInputs.remove(option)
        })
    }
    inputs[inputName] = input
}

export const UpdateColorPickerHexCodeText = (option) => {
    if (!option.value) return
    const hexCode = GetColorPickerHexCode(option)
    UpdateInputFieldText(option, hexCode)
    getInput(option).setRGBA(option.value)
}
export const UpdateInputFieldText = (option, newValue) => {
    if (option.value == null) return
    if (getInput(option)) {
        getInput(option).setText(`${newValue}`)
    }
}
export const rgbToHex = (r, g, b, a = -1) => {
    let list = [r, g, b]
    if (a != -1) {
        list.push(a)
    }
    let hexCode = "#"
    list.forEach(value => {
        hexCode += value.toString(16).padStart(2, "0").toUpperCase()
    })
    return hexCode
}
export const rgbArrayToHex = (arr) => {
    const alpha = arr.length > 3 && arr[3] != null ? Math.floor(arr[3]) : -1
    return rgbToHex(Math.floor(arr[0]), Math.floor(arr[1]), Math.floor(arr[2]), alpha)
}
export const GetColorPickerHexCode = (option) => {
    return rgbArrayToHex(option.extra?.allowAlpha ? option.value : option.value.slice(0, 3))
}
export const hexToRgbArray = (hex) => {
    hex = hex.replaceAll("#", "")
    hex = hex.padEnd(8, '0')
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const a = parseInt(hex.slice(6, 8), 16)
    return [r, g, b, a]
}
export const openUrl = (url) => {
    try {
        FileLib.open(url)
    }
    catch (e) {
        Client.currentGui.close()
        ChatMessage("§cFailed to open link: " + url)
    }
}

const markdownCache = new Map()
export const drawMarkdown = (mx, my, x, y, width, option) => {
    const cacheKey = `${option.value}-${width}`
    if (markdownCache.has(cacheKey)) {
        var { height, elements } = markdownCache.get(cacheKey)
    } else {
        const parsed = parseMarkdown(option.value, width)
        markdownCache.set(cacheKey, parsed)
        var { height, elements } = parsed
    }

    return {
        height,
        draw: (drawContext) => {
            const colors = Variables.globalColors
            const textShadow = Variables.globalConfig.globalTextShadow
            const primaryColor = colors.primary
            const tertiaryColor = colors.tertiary
            const darkColor = colors.dark
            const { drawGUIString, drawRect, drawRoundedRect, getStringWidth } = ZRenderLib
            elements.forEach(element => {
                switch (element.type) {
                    case 'codeBlock':
                        drawRoundedRect(drawContext, element.outlineX + x, element.outlineY + y, element.outlineW, element.outlineH, 4, primaryColor)
                        drawRoundedRect(drawContext, element.innerX + x, element.innerY + y, element.innerW, element.innerH, 3, tertiaryColor)
                        for (let j = 0; j < element.lines.length; j++) {
                            let line = element.lines[j]
                            drawGUIString(drawContext, line.text, line.x + x, line.y + y, line.color, 1, false, textShadow, 512)
                        }
                        break

                    case 'divider':
                        drawRect(drawContext, element.x + x, element.y + y, element.w, 1, colors.primary)
                        break

                    case 'heading':
                        const headingText = applyInlineFormatting(drawContext, element.text, element.x + x, element.y + y, mx, my, darkColor, getStringWidth)
                        drawGUIString(drawContext, headingText, element.x + x, element.y + y, colors.text, element.scale, false, textShadow, 512)
                        break

                    case 'blockquote':
                        const bqText = applyInlineFormatting(drawContext, element.text, element.textX + x, element.y + y, mx, my, darkColor, getStringWidth)
                        drawGUIString(drawContext, element.prefix + bqText, element.x + x, element.y + y, colors.bright, 1, false, textShadow, 512)
                        break

                    case 'list':
                        const listText = applyInlineFormatting(drawContext, element.text, element.x + x, element.y + y, mx, my, darkColor, getStringWidth)
                        drawGUIString(drawContext, "§6• §r" + listText, element.x + x, element.y + y, colors.text, 1, false, textShadow, 512)
                        break

                    case 'centered':
                    case 'text':
                        const text = applyInlineFormatting(drawContext, element.text, element.x + x, element.y + y, mx, my, darkColor, getStringWidth)
                        drawGUIString(drawContext, text, element.x + x, element.y + y, colors.text, 1, false, textShadow, 512)
                        break
                }
            })
        },
    }
}

function parseMarkdown(content, width) {
    let currentX = 0
    let currentY = 0
    let insideCodeBlock = false
    let codeBlockLines = []
    const elements = []
    const lines = splitIntoLines(content, width)
    const { getStringWidth, YELLOW, WHITE } = ZRenderLib

    lines.forEach(line => {
        currentY += 12

        let trimmedLine = line.trim()
        if (trimmedLine.startsWith("```")) {
            if (trimmedLine == "```") {
                currentY -= 12
            } else {
                let codeText = line.replace("```", "")
                currentY += 4
                codeBlockLines.push({
                    text: codeText,
                    x: currentX + 4,
                    y: currentY,
                    width: getStringWidth(codeText),
                    color: YELLOW,
                })
            }

            if (insideCodeBlock && codeBlockLines.length > 0) {
                let maxWidth = Math.max(...codeBlockLines.map(l => l.width))
                let totalHeight = codeBlockLines.length * 12
                let padding = 4
                let fx = codeBlockLines[0].x
                let fy = codeBlockLines[0].y

                elements.push({
                    type: 'codeBlock',
                    outlineX: fx - padding - 1,
                    outlineY: fy - padding - 1,
                    outlineW: maxWidth + 10,
                    outlineH: totalHeight + 6,
                    innerX: fx - padding,
                    innerY: fy - padding,
                    innerW: maxWidth + 8,
                    innerH: totalHeight + 4,
                    lines: codeBlockLines.slice(),
                })

                currentY += 4
                codeBlockLines = []
            }

            insideCodeBlock = !insideCodeBlock
            return
        }

        if (insideCodeBlock) {
            codeBlockLines.push({
                text: line,
                x: currentX + 4,
                y: currentY,
                width: getStringWidth(line),
                color: WHITE,
            })
            return
        }

        let centeredMatch = line.match(/^(?:->(.+)<-|:(.+):)$/)
        let isCentered = !!centeredMatch
        let processLine = isCentered ? (centeredMatch[1] || centeredMatch[2]).trim() : line
        let firstChar = processLine.trim()[0]

        // Dividers
        if ((firstChar == '-' || firstChar == '*') && /^[-*]{3,}$/.test(processLine.trim())) {
            currentY -= 8
            elements.push({
                type: 'divider',
                x: currentX,
                y: currentY + 7,
                w: width - 12,
            })
            return
        }

        // Headings
        if (firstChar == '#') {
            let heading = processLine.match(/^(#{1,3}) (.+)/)
            if (heading) {
                let level = heading[1].length
                let headingText = heading[2]
                let headingX = isCentered ? currentX + (width - getStringWidth(headingText) * (1 + level)) / 2 : currentX
                elements.push({
                    type: 'heading',
                    text: headingText,
                    x: headingX,
                    y: currentY,
                    scale: level + 1,
                })
                currentY += 8 * level
                return
            }
        }

        // Blockquotes
        if (firstChar == '>') {
            let blockquote = processLine.match(/^(>+)\s(.+)/)
            if (blockquote) {
                let depth = blockquote[1].length
                let prefix = ("§l|    §r").repeat(depth)
                let bqText = blockquote[2]
                let totalWidth = getStringWidth(prefix + bqText)
                let bqX = isCentered ? currentX + (width - totalWidth) / 2 : currentX
                elements.push({
                    type: 'blockquote',
                    text: bqText,
                    prefix: prefix,
                    x: bqX,
                    textX: bqX + depth * 10,
                    y: currentY,
                })
                return
            }
        }

        // Lists
        if (processLine[0] == ' ' || firstChar == '*') {
            let list = processLine.match(/^(\s*)\* (.+)/)
            if (list) {
                let listText = list[2]
                let indent = list[1].length * 4
                let totalWidth = getStringWidth("• " + listText)
                let listX = isCentered ? currentX + (width - totalWidth) / 2 + indent : currentX + indent
                elements.push({
                    type: 'list',
                    text: listText,
                    x: listX,
                    y: currentY,
                })
                return
            }
        }

        // Centered text
        if (isCentered) {
            let textWidth = getStringWidth(processLine)
            elements.push({
                type: 'centered',
                text: processLine,
                x: currentX + (width - textWidth) / 2,
                y: currentY,
            })
            return
        }

        // Regular text
        elements.push({
            type: 'text',
            text: line,
            x: currentX,
            y: currentY,
        })
    })

    return {
        height: currentY,
        elements,
    }
}

function applyInlineFormatting(drawContext, paragraph, x, y, mx, my, darkColor, getStringWidth) {
    // Bold: ** or __
    paragraph = paragraph.replace(/\*\*(.+?)\*\*/g, "§l$1§r")
    paragraph = paragraph.replace(/__(.+?)__/g, "§l$1§r")

    // Italics: * or _ (process after bold to avoid conflicts)
    paragraph = paragraph.replace(/\*(.+?)\*/g, "§o$1§r")
    paragraph = paragraph.replace(/_(.+?)_/g, "§o$1§r")

    // Strikethrough: ~~
    paragraph = paragraph.replace(/~~(.+?)~~/g, "§m$1§r")

    // Inline code
    const codeRegex = /`(.+?)`/g
    let match
    while ((match = codeRegex.exec(paragraph)) != null) {
        let codeText = match[1]
        let codeX = x + getStringWidth(paragraph.slice(0, match.index))

        ZRenderLib.drawRoundedRect(drawContext, codeX - 2, y - 2, getStringWidth(codeText) + 3, 12, 4, darkColor)
        paragraph = paragraph.replace(match[0], "§7" + codeText + "§r")
        codeRegex.lastIndex = match.index + codeText.length
    }

    // Links
    const linkRegex = /\[([^\[\]]+)\]\(([^)]+)\)/g
    let linkMatch

    while ((linkMatch = linkRegex.exec(paragraph)) != null) {
        let linkText = linkMatch[1]
        let linkUrl = linkMatch[2]
        let linkX = x + getStringWidth(paragraph.slice(0, linkMatch.index))

        if (isMouseover(mx, my, linkX, y, getStringWidth(linkText), 10)) {
            if (isElementClicked(`link-${linkUrl}`)) {
                openUrl(linkUrl)
            }
        }

        paragraph = paragraph.replace(linkMatch[0], "§9§n" + linkText + "§r")
    }

    return paragraph
}

export const RemoveOptionByVarName = (optionList, varName) => {
    for (let i = 0; i < optionList.length; i++) {
        if (optionList[i][1] == varName) {
            optionList.splice(i, 1)
            return
        }
    }
}

export const ResetColorPickerFromRGB = (option, rgb) => {
    const [r, g, b, a = 255] = rgb.map(v => Math.max(0, Math.min(255, v)))

    const R = r / 255
    const G = g / 255
    const B = b / 255
    const max = Math.max(R, G, B)
    const min = Math.min(R, G, B)
    const delta = max - min

    let hue = 0
    if (delta != 0) {
        if (max == R) {
            hue = ((G - B) / delta) % 6
        } else if (max == G) {
            hue = (B - R) / delta + 2
        } else {
            hue = (R - G) / delta + 4
        }
    }
    hue = (hue + 6) % 6
    const hueSelection = hue / 6
    const saturation = max == 0 ? 0 : delta / max
    const value = max
    const xDiff = 1 - saturation
    const yDiff = value
    const hueColor = getColorFromHueBar(hueSelection * 128, 128)

    option.extraPersistent.hueSelection = hueSelection
    option.extraPersistent.hueColor = [...hueColor]
    option.extraPersistent.value = [...hueColor, a]
    option.extraPersistent.xDif = xDiff
    option.extraPersistent.yDif = yDiff
    option.value = [
        Math.min(255, Math.max(0, option.extraPersistent.value[0] + (255 - option.extraPersistent.value[0]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
        Math.min(255, Math.max(0, option.extraPersistent.value[1] + (255 - option.extraPersistent.value[1]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
        Math.min(255, Math.max(0, option.extraPersistent.value[2] + (255 - option.extraPersistent.value[2]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
        a,
    ]

    if (getInput(option)) {
        UpdateColorPickerHexCodeText(option)
    }
}

export const drawHueBar = (drawContext, x, y, width, height) => {
    ZRenderLib.drawSimpleGradientRGBA(drawContext, x                , y, width / 6, height, 255, 0, 0, 255, 255, 255, 0, 255, ZRenderLib.GradientDirection.LEFT_TO_RIGHT)
    ZRenderLib.drawSimpleGradientRGBA(drawContext, x + width / 6 * 1, y, width / 6, height, 255, 255, 0, 255, 0, 255, 0, 255, ZRenderLib.GradientDirection.LEFT_TO_RIGHT)
    ZRenderLib.drawSimpleGradientRGBA(drawContext, x + width / 6 * 2, y, width / 6, height, 0, 255, 0, 255, 0, 255, 255, 255, ZRenderLib.GradientDirection.LEFT_TO_RIGHT)
    ZRenderLib.drawSimpleGradientRGBA(drawContext, x + width / 6 * 3, y, width / 6, height, 0, 255, 255, 255, 0, 0, 255, 255, ZRenderLib.GradientDirection.LEFT_TO_RIGHT)
    ZRenderLib.drawSimpleGradientRGBA(drawContext, x + width / 6 * 4, y, width / 6, height, 0, 0, 255, 255, 255, 0, 255, 255, ZRenderLib.GradientDirection.LEFT_TO_RIGHT)
    ZRenderLib.drawSimpleGradientRGBA(drawContext, x + width / 6 * 5, y, width / 6, height, 255, 0, 255, 255, 255, 0, 0, 255, ZRenderLib.GradientDirection.LEFT_TO_RIGHT)
}
export const getColorFromHueBar = (x, totalWidth) => {
    const segmentWidth = totalWidth / 6
    const segmentIndex = Math.floor((x % totalWidth) / segmentWidth)
    const positionInSegment = ((x % totalWidth) % segmentWidth) / segmentWidth
    const colors = [
        [
            [1, 0, 0],
            [1, 1, 0],
        ], // Red → Yellow
        [
            [1, 1, 0],
            [0, 1, 0],
        ], // Yellow → Green
        [
            [0, 1, 0],
            [0, 1, 1],
        ], // Green → Cyan
        [
            [0, 1, 1],
            [0, 0, 1],
        ], // Cyan → Blue
        [
            [0, 0, 1],
            [1, 0, 1],
        ], // Blue → Magenta
        [
            [1, 0, 1],
            [1, 0, 0],
        ], // Magenta → Red
    ]
    const startColor = colors[segmentIndex][0]
    const endColor = colors[segmentIndex][1]
    return [
        (startColor[0] + (endColor[0] - startColor[0]) * positionInSegment) * 255,
        (startColor[1] + (endColor[1] - startColor[1]) * positionInSegment) * 255,
        (startColor[2] + (endColor[2] - startColor[2]) * positionInSegment) * 255,
    ]
}
export const getLongest = (strArr) => {
    const key = JSON.stringify(strArr)
    if (longestStringCache.has(key)) {
        return longestStringCache.get(key)
    }

    let longest = {
        str: "",
        width: 0,
    }
    strArr.forEach(str => {
        const width = ZRenderLib.getStringWidth(str)
        if (width <= longest.width) return
        longest = {
            str: str,
            width: width,
        }
    })
    longestStringCache.set(key, longest)
    return longest
}
let hoverArea = null
export const setHoverArea = (x, y, width, height) => {
    hoverArea = { x: x, y: y, width: width, height: height }
}
export const clearHoverArea = () => {
    hoverArea = null
}
export const isInHoverArea = (x, y, w, h) => {
    if (!hoverArea) return true
    return x + w > hoverArea.x && x < hoverArea.x + hoverArea.width && y + h > hoverArea.y && y < hoverArea.y + hoverArea.height
}
let isMouseBlocked = false
export const setMouseBlocked = (isBlocked) => {
    isMouseBlocked = isBlocked
}
export const isMouseover = (mx, my, x, y, w, h) => {
    if (isMouseBlocked) return false
    if (hoverArea && (mx < hoverArea.x || mx > hoverArea.x + hoverArea.width || my < hoverArea.y || my > hoverArea.y + hoverArea.height)) return false
    return mx > x && mx < x + w && my > y && my < y + h
}
export const drawHighlight = (drawContext, x, y, w, h) => {
    ZRenderLib.drawRectRGBA(drawContext, x, y, w, h, 255, 0, 0, 155)
}
export const drawRoundOutline = (drawContext, x, y, w, h, outline, color, radius) => {
    ZRenderLib.drawRoundedRect(drawContext, x, y, w, h, radius, outline) // outline
    ZRenderLib.drawRoundedRect(drawContext, x + 1, y + 1, w - 2, h - 2, radius - 1, color) // inner
}
export const drawOutline = (drawContext, x, y, w, h, color, zOffset = 0) => {
    ZRenderLib.drawRect(drawContext, x, y, 1, h, color, zOffset)
    ZRenderLib.drawRect(drawContext, x, y, w, 1, color, zOffset)
    ZRenderLib.drawRect(drawContext, x, y + h, w, 1, color, zOffset)
    ZRenderLib.drawRect(drawContext, x + w, y, 1, h + 1, color, zOffset)
}
const splitIntoLinesCache = new Map()
const SPLIT_LINES_CACHE_MAX = 512
export const splitIntoLines = (string, desiredLength) => {
    const str = string.toString()
    const key = str + "\0" + Math.floor(desiredLength)
    const cached = splitIntoLinesCache.get(key)
    if (cached != undefined) return cached

    const paragraphs = str.split(/\r?\n/)
    const lines = []
    for (let p = 0; p < paragraphs.length; p++) {
        let paragraph = paragraphs[p]
        if (paragraph.trim() == '') {
            lines.push(" ")
            continue
        }
        let words = paragraph.split(" ")
        let currentLine = ""
        for (let w = 0; w < words.length; w++) {
            let word = words[w]
            if (currentLine.length == 0) {
                currentLine = word
            } else {
                let candidate = currentLine + " " + word
                if (ZRenderLib.getStringWidth(candidate) <= desiredLength) {
                    currentLine = candidate
                } else {
                    lines.push(currentLine)
                    currentLine = word
                }
            }
        }
        if (currentLine.length > 0) {
            lines.push(currentLine)
        }
    }
    if (splitIntoLinesCache.size >= SPLIT_LINES_CACHE_MAX) {
        splitIntoLinesCache.clear()
    }
    splitIntoLinesCache.set(key, lines)
    return lines
}
export const drawTooltip = (drawContext, line, x, y, colorArr, opacity) => {
    const height = 10 + 6
    const bgColor = [...colorArr.slice(0, 3), opacity]
    const textColor = [...Variables.globalColors.text.slice(0, 3), opacity]
    ZRenderLib.drawRoundedRect(drawContext, x + 2, y - height / 2, ZRenderLib.getStringWidth(line) + 8, height, 4, bgColor)
    ZRenderLib.drawGUIString(drawContext, line, x + 6, y - 4, textColor, 1, false, Variables.globalConfig.globalTextShadow, 512)
}
export const lerp = (current, target, startTime, duration) => {
    const elapsedTime = Date.now() - startTime
    const progress = Math.min(elapsedTime / duration, 1)
    if (progress == 0 || progress == 1) {
        return current + progress * (target - current)
    }
    const middlePhase = progress * (2 - progress)
    return Math.round((current + (middlePhase * (target - current))) * 100) / 100
}
export const interpColor = (arr1, arr2, factor) => {
    let result = []
    for (let i = 0; i < 3; i++) {
        result[i] = Math.round(arr1[i] + (arr2[i] - arr1[i]) * factor)
    }
    return result
}
export const setAlpha = (arr, opacity) => {
    let result = [arr[0], arr[1], arr[2], arr[3]]
    result[3] = (result[3] ?? 255) * opacity
    return result
}

const letters = [
    'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
    '`', '~', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '-', '=', '+', '[', ']', '{', '}', '\\', '|', ';', ':', "'", '"', ',', '.', '<', '>', '/', '?', '_', ' ',
]
const numbers = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '-',
]
export class TextInput {
    _onGuiKey = []
    _onExit = []
    _onEnter = []
    pointerIndex = 0
    text = ""
    isActive = false
    rgba = [255, 255, 255, 255]
    cursorTicks = 0
    cursorActive = true
    scrollOffset = 0
    allSelected = false

    selectedTextColor = [255, 255, 85, 255]
    cursorColors = [
        [220, 220, 220, 255],
        [180, 180, 180, 255],
    ]
    selectionColor = [60, 110, 200, 160]
    maxCursorTicks = 100
    constructor(placeholderText, useGlobalTextColor, number, password) {
        this.password = password
        this.placeholderText = placeholderText
        this.useGlobalTextColor = useGlobalTextColor
        this.regs = [
            register("guiKey", (char, keyCode, gui, event) => {
                if (!this.isActive) return
                cancel(event)
                switch (keyCode) {
                    case ZKeys.getKeyCode("KEY_ENTER"):
                        this.callOnEnter()
                        break
                    case ZKeys.getKeyCode("KEY_ESCAPE"):
                        this.callOnExit()
                        break
                    case ZKeys.getKeyCode("KEY_BACKSPACE"):
                        if (this.allSelected) {
                            this.removeSelectedText()
                            this.callOnGuiKey()
                            break
                        }
                        const cursorIndex = this.text.length - this.pointerIndex
                        let deleteIndex = Math.max(0, cursorIndex - 1)
                        while (ZKeys.isCtrlDown() && deleteIndex > 0 && this.text[deleteIndex - 1] != " ") {
                            deleteIndex--
                        }
                        this.text = this.text.slice(0, deleteIndex) + this.text.slice(cursorIndex)
                        this.callOnGuiKey()
                        break
                    case ZKeys.getKeyCode("KEY_DELETE"):
                        if (this.allSelected) {
                            this.removeSelectedText()
                            this.callOnGuiKey()
                            break
                        }
                        if (this.pointerIndex > 0) {
                            this.text = this.text.slice(0, this.text.length - this.pointerIndex) + this.text.slice(this.text.length - this.pointerIndex + 1, this.text.length)
                            this.pointerIndex--
                            this.callOnGuiKey()
                        }
                        break
                    case ZKeys.getKeyCode("KEY_LEFT"):
                        if (this.allSelected) {
                            this.allSelected = false
                            this.pointerIndex = this.text.length
                            break
                        }
                        if (this.pointerIndex < this.text.length) {
                            this.pointerIndex++
                        }
                        break
                    case ZKeys.getKeyCode("KEY_RIGHT"):
                        if (this.allSelected) {
                            this.allSelected = false
                            break
                        }
                        if (this.pointerIndex > 0) {
                            this.pointerIndex--
                        }
                        break
                    case ZKeys.getKeyCode("KEY_A"):
                        if (ZKeys.isCtrlDown()) {
                            this.allSelected = this.text.length > 0
                            this.pointerIndex = 0
                            return
                        }
                        break
                    case ZKeys.getKeyCode("KEY_C"):
                        if (ZKeys.isCtrlDown()) {
                            if (this.allSelected) {
                                Client.copy(this.text)
                            }
                            return
                        }
                        break
                    case ZKeys.getKeyCode("KEY_X"):
                        if (ZKeys.isCtrlDown()) {
                            if (this.allSelected) {
                                Client.copy(this.text)
                                this.removeSelectedText()
                                this.callOnGuiKey()
                            }
                            return
                        }
                        break
                    case ZKeys.getKeyCode("KEY_V"):
                        if (ZKeys.isCtrlDown()) {
                            const copiedText = Client.paste()
                            if (copiedText) {
                                this.removeSelectedText()
                                this.text = this.text.slice(0, this.text.length - this.pointerIndex) + copiedText + this.text.slice(this.text.length - this.pointerIndex, this.text.length)
                                this.callOnGuiKey()
                            }
                            return
                        }
                        break
                    case ZKeys.getKeyCode("KEY_SPACE"):
                        char = " "
                    default:
                        break
                }
                const cleanChar = ChatLib.removeFormatting(`${char ?? ""}`)
                if (!number && !letters.includes(cleanChar.toLowerCase())) return
                if (number && !numbers.includes(cleanChar)) return
                this.removeSelectedText()
                this.text = this.text.slice(0, this.text.length - this.pointerIndex) + ZKeys.getModifiedCharacter(char) + this.text.slice(this.text.length - this.pointerIndex, this.text.length)
                this.callOnGuiKey()
            }),
            register("guiClosed", () => {
                if (!this.isActive) return
                this.callOnExit()
            }),
        ]
    }
    setText(text) {
        this.text = text
        this.pointerIndex = 0
        this.allSelected = false
    }
    removeSelectedText() {
        if (!this.allSelected) return
        this.text = ""
        this.pointerIndex = 0
        this.allSelected = false
    }
    draw(drawContext, x, y, w, h, reservedRightWidth = 6) {
        const mx = Client.getMouseX()
        const my = Client.getMouseY()
        let text = this.text || ""
        if (!this.isActive || isLeftMouseButtonClicked(true)) {
            this.allSelected = false
        }
        if (!this.isActive) {
            if (!this.text) {
                text = this.placeholderText || ""
            } else if (this.password) {
                text = ("*").repeat(this.text.length)
            }
        }
        const newColor = this.isActive || isMouseover(mx, my, x - 2, y - 2, w + 4, h + 4) ? this.selectedTextColor : (this.useGlobalTextColor ? Variables.globalColors.text : this.rgba)

        const effectiveWidth = Math.max(0, w - reservedRightWidth)
        const cursorX = ZRenderLib.getStringWidth(text.slice(0, text.length - this.pointerIndex))

        if (this.isActive) {
            if (cursorX - this.scrollOffset > effectiveWidth - 2) {
                this.scrollOffset = cursorX - effectiveWidth + 2
            }
            if (cursorX - this.scrollOffset < 0) {
                this.scrollOffset = cursorX
            }
        } else {
            this.scrollOffset = 0
        }

        let realWidth = 0
        let startIndex = 0
        if (this.scrollOffset > 0) {
            for (startIndex = 0; startIndex < text.length; startIndex++) {
                let charWidth = ZRenderLib.getStringWidth(text[startIndex])
                if (realWidth + charWidth > this.scrollOffset) {
                    break
                }
                realWidth += charWidth
            }
        }
        const remainderWidth = this.scrollOffset - realWidth
        const visibleText = text.slice(startIndex)
        const drawX = x + 2 - remainderWidth

        drawContext.enableScissor(x, y - 2, x + effectiveWidth, y + h + 4)
        if (this.allSelected) {
            ZRenderLib.drawRect(drawContext, drawX, y + 1, ZRenderLib.getStringWidth(visibleText), 10, this.selectionColor)
        }
        ZRenderLib.drawGUIString(drawContext, visibleText, drawX, y + 2, newColor, 1, false, Variables.globalConfig.globalTextShadow, 2048)

        if (this.isActive) {
            this.cursorTicks++
            if (this.cursorTicks >= this.maxCursorTicks) {
                this.cursorTicks = 0
                this.cursorActive = !this.cursorActive
            }
            ZRenderLib.drawRect(drawContext, x + cursorX + 1 - this.scrollOffset, y + 1, 1, 10, this.cursorActive ? this.cursorColors[0] : this.cursorColors[1])
        }
        drawContext.disableScissor()
    }
    getWidth() {
        const text = this.text || this.placeholderText || ""
        return ZRenderLib.getStringWidth(text)
    }
    setRGBA(rgba) {
        this.rgba = rgba
    }
    onGuiKey(cb) {
        this._onGuiKey.push(cb)
    }
    callOnGuiKey() {
        if (!this.isActive) return
        this._onGuiKey.forEach(cb => cb(this.text))
        this.pointerIndex = Math.min(this.pointerIndex, this.text.length)
    }
    onExit(cb) {
        this._onExit.push(cb)
    }
    callOnExit() {
        if (!this.isActive) return
        this.isActive = false
        this._onExit.forEach(cb => cb(this.text))
    }
    onEnter(cb) {
        this._onEnter.push(cb)
    }
    callOnEnter() {
        if (!this.isActive) return
        this.isActive = false
        this._onEnter.forEach(cb => cb(this.text))
    }
    deconstruct() {
        this.regs.forEach(reg => reg.unregister())
        this._onGuiKey = []
        this._onExit = []
    }
}
const wrapEditableText = (text, maxWidth) => {
    const lineList = []
    let lineStart = 0
    let lineWidth = 0
    let nextWordStart = -1
    for (let i = 0; i < text.length; i++) {
        let character = text[i]
        if (character == "\n") {
            lineList.push({ start: lineStart, end: i })
            lineStart = i + 1
            lineWidth = 0
            nextWordStart = -1
            continue
        }
        lineWidth += ZRenderLib.getStringWidth(character)
        if (character == " ") {
            nextWordStart = i + 1
            continue
        }
        if (lineWidth <= maxWidth || i == lineStart) continue
        let nextLineStart = nextWordStart == -1 ? i : nextWordStart
        lineList.push({ start: lineStart, end: nextLineStart })
        lineStart = nextLineStart
        lineWidth = ZRenderLib.getStringWidth(text.slice(lineStart, i + 1))
        nextWordStart = -1
    }
    lineList.push({ start: lineStart, end: text.length })
    return lineList
}
export class TextArea {
    text = ""
    isActive = false
    isLocked = false
    isSelecting = false
    cursorIndex = 0
    selectionIndex = 0
    firstVisibleLine = 0
    shouldScrollToCursor = false
    lineList = [{ start: 0, end: 0 }]
    textWidth = 0
    lineHeight = 10
    padding = 4
    cursorColors = [
        [220, 220, 220, 255],
        [180, 180, 180, 255],
    ]
    selectionColor = [60, 110, 200, 160]
    constructor(placeholderText, maxLength) {
        this.placeholderText = placeholderText
        this.maxLength = maxLength
        this.regs = [
            register("guiKey", (char, keyCode, gui, event) => {
                if (!this.isActive || keyCode == ZKeys.getKeyCode("KEY_ESCAPE")) return
                cancel(event)
                this.handleKey(char, keyCode)
            }),
            register("guiClosed", () => {
                this.isActive = false
            }),
        ]
    }
    handleKey(char, keyCode) {
        const selectionStart = Math.min(this.cursorIndex, this.selectionIndex)
        const selectionEnd = Math.max(this.cursorIndex, this.selectionIndex)
        const hasSelection = selectionStart != selectionEnd
        const isCtrlDown = ZKeys.isCtrlDown()
        const shouldCollapse = hasSelection && !ZKeys.isShiftDown()
        switch (keyCode) {
            case ZKeys.getKeyCode("KEY_ENTER"):
            case ZKeys.getKeyCode("KEY_NUMPADENTER"):
                this.insertText("\n")
                return
            case ZKeys.getKeyCode("KEY_BACKSPACE"):
                if (!hasSelection) {
                    this.selectionIndex = isCtrlDown ? this.getPreviousWordIndex() : Math.max(0, this.cursorIndex - 1)
                }
                this.insertText("")
                return
            case ZKeys.getKeyCode("KEY_DELETE"):
                if (!hasSelection) {
                    this.selectionIndex = Math.min(this.text.length, this.cursorIndex + 1)
                }
                this.insertText("")
                return
            case ZKeys.getKeyCode("KEY_LEFT"):
                this.moveCursor(shouldCollapse ? selectionStart : Math.max(0, this.cursorIndex - 1))
                return
            case ZKeys.getKeyCode("KEY_RIGHT"):
                this.moveCursor(shouldCollapse ? selectionEnd : Math.min(this.text.length, this.cursorIndex + 1))
                return
            case ZKeys.getKeyCode("KEY_UP"):
                this.moveCursorVertically(-1)
                return
            case ZKeys.getKeyCode("KEY_DOWN"):
                this.moveCursorVertically(1)
                return
            case ZKeys.getKeyCode("KEY_HOME"):
                this.moveCursor(this.lineList[this.getLineIndex(this.cursorIndex)].start)
                return
            case ZKeys.getKeyCode("KEY_END"):
                this.moveCursor(this.getLineEndIndex(this.getLineIndex(this.cursorIndex)))
                return
            case ZKeys.getKeyCode("KEY_A"):
                if (!isCtrlDown) break
                this.selectionIndex = 0
                this.cursorIndex = this.text.length
                return
            case ZKeys.getKeyCode("KEY_C"):
                if (!isCtrlDown) break
                if (hasSelection) {
                    Client.copy(this.text.slice(selectionStart, selectionEnd))
                }
                return
            case ZKeys.getKeyCode("KEY_X"):
                if (!isCtrlDown) break
                if (hasSelection) {
                    Client.copy(this.text.slice(selectionStart, selectionEnd))
                    this.insertText("")
                }
                return
            case ZKeys.getKeyCode("KEY_V"):
                if (!isCtrlDown) break
                this.insertText(ChatLib.removeFormatting(`${Client.paste() ?? ""}`).replace(/\r\n?/g, "\n").replace(/\t/g, "    "))
                return
            case ZKeys.getKeyCode("KEY_SPACE"):
                char = " "
                break
        }
        const cleanChar = ChatLib.removeFormatting(`${char ?? ""}`)
        if (isCtrlDown || !letters.includes(cleanChar.toLowerCase())) return
        this.insertText(`${ZKeys.getModifiedCharacter(char)}`)
    }
    insertText(newText) {
        const selectionStart = Math.min(this.cursorIndex, this.selectionIndex)
        const selectionEnd = Math.max(this.cursorIndex, this.selectionIndex)
        const remainingLength = this.maxLength - this.text.length + selectionEnd - selectionStart
        const insertedText = newText.slice(0, remainingLength)
        this.text = this.text.slice(0, selectionStart) + insertedText + this.text.slice(selectionEnd)
        this.cursorIndex = selectionStart + insertedText.length
        this.selectionIndex = this.cursorIndex
        this.shouldScrollToCursor = true
        this.lineList = wrapEditableText(this.text, this.textWidth)
    }
    moveCursor(index) {
        this.cursorIndex = index
        this.shouldScrollToCursor = true
        if (!ZKeys.isShiftDown()) {
            this.selectionIndex = index
        }
    }
    moveCursorVertically(direction) {
        const lineIndex = this.getLineIndex(this.cursorIndex)
        const targetLineIndex = lineIndex + direction
        if (targetLineIndex < 0) {
            this.moveCursor(0)
            return
        }
        if (targetLineIndex >= this.lineList.length) {
            this.moveCursor(this.text.length)
            return
        }
        const cursorX = ZRenderLib.getStringWidth(this.text.slice(this.lineList[lineIndex].start, this.cursorIndex))
        this.moveCursor(this.getIndexInLine(targetLineIndex, cursorX))
    }
    getPreviousWordIndex() {
        let index = this.cursorIndex
        while (index > 0 && /\s/.test(this.text[index - 1])) {
            index--
        }
        while (index > 0 && !/\s/.test(this.text[index - 1])) {
            index--
        }
        return index
    }
    getLineIndex(index) {
        for (let i = this.lineList.length - 1; i > 0; i--) {
            if (this.lineList[i].start <= index) return i
        }
        return 0
    }
    getLineEndIndex(lineIndex) {
        const line = this.lineList[lineIndex]
        const nextLine = this.lineList[lineIndex + 1]
        if (nextLine && nextLine.start == line.end) return line.end - 1
        return line.end
    }
    getIndexInLine(lineIndex, x) {
        const lineStart = this.lineList[lineIndex].start
        const lineEnd = this.getLineEndIndex(lineIndex)
        let previousWidth = 0
        for (let i = lineStart; i < lineEnd; i++) {
            let currentWidth = ZRenderLib.getStringWidth(this.text.slice(lineStart, i + 1))
            if (x < (previousWidth + currentWidth) / 2) return i
            previousWidth = currentWidth
        }
        return lineEnd
    }
    clear() {
        this.text = ""
        this.cursorIndex = 0
        this.selectionIndex = 0
        this.firstVisibleLine = 0
        this.lineList = [{ start: 0, end: 0 }]
    }
    lock() {
        this.isLocked = true
        this.isActive = false
        this.isSelecting = false
    }
    unlock() {
        this.isLocked = false
    }
    scroll(direction) {
        this.firstVisibleLine -= Math.sign(direction)
    }
    updateMouse(mx, my, x, y, w, h, visibleLineCount) {
        const isPressed = isMouseover(mx, my, x, y, w, h) && ZKeys.isLeftMouseButtonClicked()
        if (isPressed) {
            this.isActive = true
            this.isSelecting = true
        } else if (!ZKeys.isLeftMouseButtonDown()) {
            this.isSelecting = false
        } else if (!this.isSelecting) {
            this.isActive = false
        }
        if (!this.isSelecting) return

        const lastVisibleLine = Math.min(this.lineList.length, this.firstVisibleLine + visibleLineCount) - 1
        const hoveredLine = this.firstVisibleLine + Math.floor((my - y - this.padding) / this.lineHeight)
        const lineIndex = Math.max(this.firstVisibleLine, Math.min(lastVisibleLine, hoveredLine))
        this.cursorIndex = this.getIndexInLine(lineIndex, mx - x - this.padding)
        if (isPressed && !ZKeys.isShiftDown()) {
            this.selectionIndex = this.cursorIndex
        }
    }
    draw(drawContext, mx, my, x, y, w, h) {
        const colors = Variables.globalColors
        const textShadow = Variables.globalConfig.globalTextShadow
        const textX = x + this.padding
        const textY = y + this.padding
        const textWidth = w - this.padding * 2 - 4
        const visibleLineCount = Math.floor((h - this.padding * 2) / this.lineHeight)
        if (textWidth != this.textWidth) {
            this.textWidth = textWidth
            this.lineList = wrapEditableText(this.text, textWidth)
        }

        const cursorLine = this.getLineIndex(this.cursorIndex)
        if (this.shouldScrollToCursor) {
            this.shouldScrollToCursor = false
            this.firstVisibleLine = Math.max(cursorLine - visibleLineCount + 1, Math.min(cursorLine, this.firstVisibleLine))
        }
        const maxFirstVisibleLine = Math.max(0, this.lineList.length - visibleLineCount)
        this.firstVisibleLine = Math.max(0, Math.min(maxFirstVisibleLine, this.firstVisibleLine))
        if (!this.isLocked) {
            this.updateMouse(mx, my, x, y, w, h, visibleLineCount)
        }

        drawRoundOutline(drawContext, x, y, w, h, this.isActive ? colors.primary : colors.dark, colors.darker, 4)
        if (!this.text && !this.isActive) {
            ZRenderLib.drawGUIString(drawContext, this.placeholderText, textX, textY + 1, colors.secondaryText, 1, false, textShadow, 512)
            return
        }

        const selectionStart = Math.min(this.cursorIndex, this.selectionIndex)
        const selectionEnd = Math.max(this.cursorIndex, this.selectionIndex)
        const lastLine = Math.min(this.lineList.length, this.firstVisibleLine + visibleLineCount)
        for (let i = this.firstVisibleLine; i < lastLine; i++) {
            let line = this.lineList[i]
            let lineY = textY + (i - this.firstVisibleLine) * this.lineHeight
            if (this.isActive && selectionStart < selectionEnd && selectionStart <= line.end && selectionEnd > line.start) {
                let highlightStart = ZRenderLib.getStringWidth(this.text.slice(line.start, Math.max(line.start, selectionStart)))
                let highlightEnd = ZRenderLib.getStringWidth(this.text.slice(line.start, Math.min(line.end, selectionEnd)))
                if (selectionEnd > line.end) {
                    highlightEnd += 3
                }
                ZRenderLib.drawRect(drawContext, textX + highlightStart, lineY, Math.min(textWidth, highlightEnd) - highlightStart, this.lineHeight, this.selectionColor)
            }
            ZRenderLib.drawGUIString(drawContext, this.text.slice(line.start, line.end), textX, lineY + 1, colors.text, 1, false, textShadow, 512)
        }

        const currentCursorLine = this.getLineIndex(this.cursorIndex)
        if (this.isActive && currentCursorLine >= this.firstVisibleLine && currentCursorLine < lastLine) {
            const cursorX = ZRenderLib.getStringWidth(this.text.slice(this.lineList[currentCursorLine].start, this.cursorIndex))
            const cursorColor = this.cursorColors[Date.now() % 1000 < 500 ? 0 : 1]
            ZRenderLib.drawRect(drawContext, textX + Math.min(textWidth, cursorX), textY + (currentCursorLine - this.firstVisibleLine) * this.lineHeight, 1, this.lineHeight, cursorColor)
        }

        if (maxFirstVisibleLine > 0) {
            const trackHeight = h - this.padding * 2
            const handleHeight = Math.max(8, trackHeight * visibleLineCount / this.lineList.length)
            const handleY = textY + (trackHeight - handleHeight) * this.firstVisibleLine / maxFirstVisibleLine
            ZRenderLib.drawRect(drawContext, x + w - 5, handleY, 2, handleHeight, colors.light)
        }
    }
    deconstruct() {
        this.regs.forEach(reg => reg.unregister())
    }
}
export class KeybindInput {
    _onChanged = []
    isActive = false
    ignoreUntilRelease = false
    keyName = "NONE"
    keyCode = null
    modifiers = {
        ctrl: false,
        alt: false,
        shift: false,
    }
    isMouseKey = false
    pendingModifierKey = null
    modifierTimeout = null
    modifierDelayID = `keybind_modifier_${Math.random()}`

    constructor(
        placeholderKeyName,
        keyName,
        isMouseKey,
        modifiers,
        activateInMenus,
        onPressCallback,
    ) {
        this.placeholderKeyName = placeholderKeyName
        this.keyName = keyName
        this.keyCode = ZKeys.getKeyCode(this.keyName)
        this.isMouseKey = isMouseKey
        this.modifiers = modifiers
        this.activateInMenus = activateInMenus
        this.updateText()
        this.keyPressed = false
        this.onPressCallback = onPressCallback
        this.regs = [
            register("guiKey", (_, keyCode, __, event) => {
                if (!this.isActive) return
                if (keyCode == ZKeys.getKeyCode("KEY_ESCAPE")) {
                    this.clearModifierDelay()
                    this.reset("KEY_NONE")
                    cancel(event)
                    PlaySound("minecraft:ui.button.click", 1, 1)
                    return
                }

                if (ZKeys.isModifierKeyCode(keyCode)) {
                    this.pendingModifierKey = { keyCode }
                    StartDelayedCallback(this.modifierDelayID, 250, () => {
                        if (this.pendingModifierKey && this.isActive) {
                            this.keyCode = this.pendingModifierKey.keyCode
                            this.keyName = ZKeys.getKeyName(this.keyCode)
                            this.isMouseKey = false
                            this.modifiers = { ctrl: false, alt: false, shift: false }
                            this.ignoreUntilRelease = true
                            this.pendingModifierKey = null
                            this.updateText()
                            this.callOnChanged()
                            PlaySound("minecraft:ui.button.click", 1, 1)
                        }
                    })
                    return
                }

                if (this.pendingModifierKey) {
                    this.clearModifierDelay()
                    this.pendingModifierKey = null
                }

                this.keyCode = keyCode
                this.keyName = ZKeys.getKeyName(this.keyCode)
                this.isMouseKey = false
                this.modifiers = {
                    ctrl: ZKeys.isCtrlDown(),
                    alt: ZKeys.isAltDown(),
                    shift: ZKeys.isShiftDown(),
                }
                this.ignoreUntilRelease = true
                this.updateText()
                this.callOnChanged()
                PlaySound("minecraft:ui.button.click", 1, 1)
            }),
            register("guiMouseClick", (mx, my, mb, _, event) => {
                if (!this.isActive) return
                if (mb == ZKeys.getKeyCode("LEFT_MOUSE") + ZKeys.MOUSE_KEY_OFFSET) return

                this.clearModifierDelay()
                this.pendingModifierKey = null
                this.keyCode = mb - ZKeys.MOUSE_KEY_OFFSET
                this.keyName = ZKeys.getKeyName(this.keyCode)
                this.isMouseKey = true
                this.modifiers = {
                    ctrl: ZKeys.isCtrlDown(),
                    alt: ZKeys.isAltDown(),
                    shift: ZKeys.isShiftDown(),
                }
                this.ignoreUntilRelease = true
                PlaySound("minecraft:ui.button.click", 1, 1)
                this.updateText()
                this.callOnChanged()
            }),
            register("guiClosed", () => {
                if (this.isActive) {
                    this.clearModifierDelay()
                    this.callOnChanged()
                }
            }),
            register("tick", () => {
                if (this.isActive) return
                if (this.keyName == "KEY_NONE") return
                if (this.onPressCallback == null) return
                if (!this.activateInMenus && currentInventory != null) return

                const pressed = this.isMouseKey ? ZKeys.isMouseKeyCodeDown(this.keyCode) : ZKeys.isKeyCodeDown(this.keyCode)
                if (this.ignoreUntilRelease) {
                    if (!pressed) {
                        this.ignoreUntilRelease = false
                    }
                    return
                }

                const isStandaloneModifier = ZKeys.isModifierKeyCode(this.keyCode)
                const shouldTrigger = isStandaloneModifier ? pressed : pressed && this.checkModifiers()

                if (shouldTrigger) {
                    if (!this.keyPressed) {
                        this.keyPressed = true
                        this.onPressCallback()
                    }
                } else {
                    this.keyPressed = false
                }
            }),
        ]
    }
    updateText() {
        this.text = ZKeys.getKeyComboName(this.keyName, JSON.stringify(this.modifiers))
    }
    checkModifiers() {
        let ctrlDown = this.modifiers.ctrl == ZKeys.isCtrlDown()
        let altDown = this.modifiers.alt == ZKeys.isAltDown()
        let shiftDown = this.modifiers.shift == ZKeys.isShiftDown()
        return (
            (this.modifiers.ctrl ? ctrlDown : true) &&
            (this.modifiers.alt ? altDown : true) &&
            (this.modifiers.shift ? shiftDown : true)
        )
    }
    clearModifierDelay() {
        DeleteDelayedCallback(this.modifierDelayID)
        this.pendingModifierKey = null
    }
    getWidth() {
        let text = this.text || "NONE"
        if (this.isActive) {
            text = "> " + text + " <"
        }
        return ZRenderLib.getStringWidth(text)
    }
    draw(drawContext, x, y) {
        ZRenderLib.drawGUIString(drawContext, this.isActive ? "> " + this.text + " <" : this.text, x + 2, y + 2, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
    }
    onChanged(cb) {
        this._onChanged.push(cb)
    }
    callOnChanged() {
        if (!this.isActive) return
        this.isActive = false
        this._onChanged.forEach(cb => cb(this.keyName, this.isMouseKey, this.modifiers))
    }
    reset(newKeyName = null) {
        this.clearModifierDelay()
        this.keyName = newKeyName ?? this.placeholderKeyName
        this.keyCode = ZKeys.getKeyCode(this.keyName)
        this.isMouseKey = false
        this.modifiers = {
            ctrl: false,
            alt: false,
            shift: false,
        }
        this.ignoreUntilRelease = true
        this.keyPressed = false
        this.pendingModifierKey = null
        this.updateText()
        this.callOnChanged()
    }
}

export const UpdateGlobalColors = () => {
    const defaultColors = Variables.colorPresets["Default"]
    Variables.globalColors = {
        primary: Variables.globalConfig.primaryColor ?? defaultColors.primary,
        secondary: Variables.globalConfig.secondaryColor ?? defaultColors.secondary,
        tertiary: Variables.globalConfig.tertiaryColor ?? defaultColors.tertiary,
        darker: Variables.globalConfig.darkerColor ?? defaultColors.darker,
        dark: Variables.globalConfig.darkColor ?? defaultColors.dark,
        light: Variables.globalConfig.lightColor ?? defaultColors.light,
        bright: Variables.globalConfig.brightColor ?? defaultColors.bright,
        transparent: Variables.globalConfig.transparentColor ?? defaultColors.transparent,
        text: Variables.globalConfig.textColor ?? defaultColors.text,
        secondaryText: Variables.globalConfig.secondaryTextColor ?? defaultColors.secondaryText,
    }
    return Variables.globalColors
}
