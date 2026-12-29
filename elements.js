import * as ZRenderLib from "../ZRenderLib/index"
import * as Variables from "./variables"
import * as Utils from "./utils"
import * as Hud from "./hud"

const insetSpacing = 1
const doubleInsetSpacing = insetSpacing * 2
const itemPreviewSize = 16
const itemPreviewWidth = itemPreviewSize + 4
const tooltipPreviewGap = 6
const tooltipPreviewRefreshDelay = 100
const tooltipPreviewLayouts = new Map()
const searchHighlightColor = [255, 255, 85, 90]

const getSearchableLabels = (option, config) => {
    if (option.type == "dropdown") return option.options
    if (option.type == "checkbox") return getOptionNames(getVisibleCheckboxOptions(option, config))
    if (option.type == "list") return getOptionNames(option.options)
    const labels = []
    if (option.type == "selectionGrid") {
        option.options.forEach(row => {
            labels.push(row.name)
            row.choices.forEach(choice => {
                labels.push(choice.name)
            })
        })
    }
    return labels
}

export const getSearchMatch = (option, lowerQuery, config) => {
    const highlightMap = new Map()
    getSearchableLabels(option, config).forEach(label => {
        const cleanLabel = "" + ChatLib.removeFormatting("" + label)
        const matchIndex = cleanLabel.toLowerCase().indexOf(lowerQuery)
        if (matchIndex == -1) return
        highlightMap.set(label, {
            x: ZRenderLib.getStringWidth(cleanLabel.slice(0, matchIndex)),
            width: ZRenderLib.getStringWidth(cleanLabel.slice(matchIndex, matchIndex + lowerQuery.length)),
        })
    })
    if (highlightMap.size == 0) return null
    return {
        highlightMap: highlightMap,
        isFiltered: false,
    }
}

const drawSearchHighlight = (drawContext, option, label, x, y) => {
    if (!option.searchMatch) return
    const highlight = option.searchMatch.highlightMap.get(label)
    if (!highlight) return
    ZRenderLib.drawRect(drawContext, x + highlight.x - 1, y - 1, highlight.width + 1, 10, searchHighlightColor)
}

export const isSearchFiltered = (option) => option.searchMatch != null && option.searchMatch.isFiltered
const isMenuOpen = (option) => option.down || isSearchFiltered(option)
const isSearchFilteredOut = (option, label) => isSearchFiltered(option) && !option.searchMatch.highlightMap.has(label)

const getMenuProgress = (option) => {
    if (isSearchFiltered(option)) return 1
    return Utils.lerp(option.progress, option.down ? 1 : 0, option.time, 100)
}

const toggleMenu = (option, hasHiddenRows) => {
    option.time = Date.now()
    if (isSearchFiltered(option)) {
        option.searchMatch.isFiltered = false
        option.down = hasHiddenRows
        option.progress = 1
        return
    }
    option.down = !option.down
    option.progress = (option.down ? 0 : 1)
}

export const getMenuHeight = (option, config) => {
    if (!isMenuOpen(option)) return 0
    if (option.type == "dropdown") return getDropdownRowCount(option) * 16
    return getCheckboxRows(option, getVisibleCheckboxOptions(option, config)).length * checkboxRowHeight
}

const drawItemPreview = (drawContext, mx, my, x, y, option, key) => {
    if (!option.getPreview || !Utils.isInHoverArea(x, y, itemPreviewSize, itemPreviewSize)) return
    const item = option.getPreview(key)
    if (!item) return

    item.draw(drawContext, x, y, 1)
    if (!Utils.isMouseover(mx, my, x, y, itemPreviewSize, itemPreviewSize)) return
    item.showTooltip(drawContext, mx, my)
}

export const getTooltipPreviewLayout = (option, width) => {
    const oldLayout = tooltipPreviewLayouts.get(option)
    if (oldLayout && oldLayout.width == width) {
        if (!oldLayout.isVisible || Date.now() - oldLayout.time < tooltipPreviewRefreshDelay) return oldLayout
    }

    const layout = {
        time: Date.now(),
        width: width,
        height: 0,
        isVisible: true,
        entries: [],
    }
    let x = 0
    let y = 0
    let rowHeight = 0
    option.getTooltipPreviews().forEach(item => {
        const tooltip = item.getTooltip()
        const scale = Math.min(1, (width - itemPreviewWidth) / tooltip.getWidth())
        const entryWidth = itemPreviewWidth + tooltip.getWidth() * scale
        const entryHeight = Math.max(itemPreviewSize, tooltip.getHeight() * scale)
        if (x > 0 && x + entryWidth > width) {
            x = 0
            y += rowHeight + tooltipPreviewGap
            rowHeight = 0
        }
        layout.entries.push({
            item: item,
            tooltip: tooltip,
            x: x,
            y: y,
            width: entryWidth,
            height: entryHeight,
            scale: scale,
        })
        x += entryWidth + tooltipPreviewGap
        rowHeight = Math.max(rowHeight, entryHeight)
    })
    layout.height = y + rowHeight
    tooltipPreviewLayouts.set(option, layout)
    return layout
}

export const drawTooltipPreviews = (drawContext, x, y, layout) => {
    layout.entries.forEach(entry => {
        const entryX = x + entry.x
        const entryY = y + entry.y
        entry.item.draw(drawContext, entryX, entryY, 1)
        if (!Utils.isInHoverArea(entryX, entryY, entry.width, entry.height)) return
        entry.tooltip.draw(drawContext, entryX + itemPreviewWidth, entryY, entry.scale)
    })
}

function _drawSwitch(drawContext, x, y, width, height, value, progress, time) {
    const handleOffset = 1
    const handleSize = 12

    const travelDistance = width - handleSize
    const xLerp = Utils.lerp(progress, travelDistance, time, 300)
    const startColor = value ? Variables.globalColors.light : Variables.globalColors.primary
    const endColor = value ? Variables.globalColors.primary : Variables.globalColors.light
    const handleX = value
        ? x + xLerp
        : x + travelDistance - xLerp

    // Draw track
    ZRenderLib.drawRoundedRect(drawContext, x - insetSpacing, y - insetSpacing, width + doubleInsetSpacing, height + doubleInsetSpacing, 3, Variables.globalColors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, x, y, width, height, 2, Utils.interpColor(startColor, endColor, Utils.lerp(progress / 30, 1, time, 200)))

    // Draw handle
    ZRenderLib.drawRoundedRect(drawContext, handleX - insetSpacing, y - handleOffset - insetSpacing, handleSize + doubleInsetSpacing, handleSize + doubleInsetSpacing, 3, Variables.globalColors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, handleX, y - handleOffset, handleSize, handleSize, 2, ZRenderLib.WHITE)
}
export const drawSwitch = (drawContext, mx, my, x, y, option, mouseOver) => {
    const switchWidth = 40
    const switchHeight = 10

    if (!option.time) {
        option.time = Date.now()
        option.progress = switchWidth - 12
    }
    const switchX = option.getPreview ? x + itemPreviewWidth : x
    drawItemPreview(drawContext, mx, my, x, y - 3, option, option.varname)
    _drawSwitch(drawContext, switchX, y, switchWidth, switchHeight, option.value, option.progress, option.time)
    if (mouseOver && Utils.isElementClicked(`${option.varname}-switch`)) {
        option.value = !option.value
        option.time = Date.now()
        option.progress = 0
        option.changed = true
    }
}

export const drawText = (drawContext, mx, my, x, y, width, option, settingsObject, mouseOver) => {
    if (!Utils.getInput(option)) {
        Utils.setInput(option, new Utils.TextInput("Type here...", true, option.extra.number, option.extra.password))
        Utils.getInput(option).text = `${option.value ?? ""}`

        Utils.getInput(option).onGuiKey((text) => {
            Utils.getInput(option).text = text
        })
        const onExit = (text) => {
            const newValue = option.extra.number ? parseFloat(text) || 0 : text
            if (option.extra.number) {
                Utils.UpdateInputFieldText(option, newValue)
            }
            if (option.value == newValue) return
            const oldValue = JSON.parse(JSON.stringify(option.value))
            option.value = newValue
            settingsObject.callOnChanged(option, oldValue)
        }
        Utils.getInput(option).onExit(onExit)
        Utils.getInput(option).onEnter(onExit)
    }

    const resetButtonWidth = 56
    const inputAreaWidth = width - resetButtonWidth

    if (Utils.getInput(option).isActive) {
        if (Utils.isLeftMouseButtonClicked(true) && !mouseOver) {
            Utils.getInput(option).callOnExit()
        }
    } else {
        if (mouseOver && Utils.isElementClicked(`${option.varname}-input`)) {
            Utils.getInput(option).isActive = true
        }
    }

    // Draw input box
    const textWidth = Math.min(inputAreaWidth, Utils.getInput(option).getWidth() + 8)
    ZRenderLib.drawRoundedRect(drawContext, x - insetSpacing, y - insetSpacing, textWidth + doubleInsetSpacing, 14 + doubleInsetSpacing, 4, Variables.globalColors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, x, y, textWidth, 14, 3, Variables.globalColors.primary)
    Utils.getInput(option).draw(drawContext, x + 2, y + 1, inputAreaWidth, 12)
}
export const drawMcColor = (drawContext, mx, my, x, y, option, mouseOver) => {
    const totalSize = 16
    const xSpacing = 2
    const cellWidth = totalSize + xSpacing
    const insetSize = totalSize - doubleInsetSpacing

    const primaryColor = Variables.globalColors.primary
    const secondaryColor = Variables.globalColors.secondary
    const tertiaryColor = Variables.globalColors.tertiary
    const textShadow = Variables.globalConfig.globalTextShadow

    option.hovered = false
    const drawColorCell = (col, idx, yPos, valueIdx, stringOffset = 0) => {
        const xPos = x + idx * cellWidth
        const cellX = xPos - insetSpacing
        const cellY = yPos - insetSpacing

        // Draw backgrounds
        ZRenderLib.drawRoundedRect(drawContext, cellX, cellY, totalSize, totalSize, 4, tertiaryColor)
        ZRenderLib.drawRoundedRect(drawContext, xPos, yPos, insetSize, insetSize, 3, option.value[valueIdx] == col ? primaryColor : secondaryColor)

        // Handle interaction
        const isHover = Utils.isMouseover(mx, my, xPos, yPos, totalSize, totalSize)
        if (isHover) {
            option.hovered = true
        }
        const text = isHover ? col : `§${col}${col}`
        const textX = xPos + 4 + stringOffset
        const textY = yPos + 3

        ZRenderLib.drawGUIString(drawContext, text, textX, textY, Variables.globalColors.text, 1, false, textShadow, 512)

        if (isHover && Utils.isElementClicked(`${option.varname}-${valueIdx}-${col}`)) {
            option.value[valueIdx] = option.value[valueIdx] == col ? "" : col
            option.changed = true
        }
    }

    const colorCodes = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "a", "b", "c", "d", "e", "f"]
    colorCodes.forEach((col, i) => drawColorCell(col, i, y - 1, 0))

    // Second row: formatting codes k-o
    const formatCodes = ["k", "l", "m", "n", "o"]
    formatCodes.forEach((col, i) =>
        drawColorCell(col, i, y + 17, 1, col == "l" ? 1.5 : 0),
    )
}
export const drawColor = (drawContext, mx, my, x, y, width, option, settingsObject, mouseOver) => {
    const columnGap = 8
    const minimumBarWidth = 64
    const barWidth = Math.max(minimumBarWidth, Math.ceil((width - columnGap) / 2))
    const colorAreaWidth = width - barWidth - columnGap
    const colorAreaHeight = 76
    const barX = x + colorAreaWidth + columnGap
    const barHeight = 12
    const barSpacing = barHeight + 6
    const hueBarY = y

    // Draw hue bar
    ZRenderLib.drawRect(drawContext, barX - 1, hueBarY - 1, barWidth + 2, barHeight + 2, Variables.globalColors.primary)
    Utils.drawHueBar(drawContext, barX, hueBarY, barWidth, barHeight)

    // Draw hue bar cursor outline
    Utils.drawOutline(drawContext, barX - 1 + option.extraPersistent.hueSelection * (barWidth - 4), hueBarY - 2, 6, 15, ZRenderLib.BLACK)
    Utils.drawOutline(drawContext, barX + option.extraPersistent.hueSelection * (barWidth - 4), hueBarY - 1, 4, 13, ZRenderLib.WHITE)

    if (Utils.isMouseover(mx, my, barX, hueBarY, barWidth, barHeight) && Utils.isLeftMouseButtonClicked()) {
        option.old = JSON.parse(JSON.stringify(option.value))
        option.hueClicked = true
    }

    const alpha = option.extra.allowAlpha ? option.value[3] : 255
    if (option.hueClicked && Utils.isLeftMouseButtonClicked(true)) {
        option.extraPersistent.hueSelection = Math.max(0, Math.min(1, (mx - barX) / barWidth))
        const hueColor = Utils.getColorFromHueBar(option.extraPersistent.hueSelection * 128, 128)
        option.extraPersistent.hueColor = [...hueColor]
        option.extraPersistent.value = [...hueColor, alpha]
        option.value = [
            Math.min(255, Math.max(0, option.extraPersistent.value[0] + (255 - option.extraPersistent.value[0]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
            Math.min(255, Math.max(0, option.extraPersistent.value[1] + (255 - option.extraPersistent.value[1]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
            Math.min(255, Math.max(0, option.extraPersistent.value[2] + (255 - option.extraPersistent.value[2]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
            alpha,
        ]
        Utils.UpdateColorPickerHexCodeText(option)
    } else {
        if (option.hueClicked) {
            option.changed = true
        }
        option.hueClicked = false
    }

    let hexInputY = y + barSpacing
    if (option.extra.allowAlpha) {
        const alphaBarY = hexInputY
        hexInputY += barSpacing

        // Draw alpha bar
        ZRenderLib.drawRect(drawContext, barX - 1, alphaBarY - 1, barWidth + 2, barHeight + 2, Variables.globalColors.primary)
        ZRenderLib.drawRect(drawContext, barX, alphaBarY, barWidth, barHeight, ZRenderLib.WHITE)
        ZRenderLib.drawSimpleGradient(
            drawContext,
            barX, alphaBarY, barWidth, barHeight,
            ZRenderLib.WHITE,
            option.value.slice(0, 3),
            ZRenderLib.GradientDirection.LEFT_TO_RIGHT,
        )

        // Draw alpha bar cursor outline
        Utils.drawOutline(drawContext, barX - 1 + option.value[3] / 255 * (barWidth - 4), alphaBarY - 2, 6, 15, ZRenderLib.BLACK)
        Utils.drawOutline(drawContext, barX + option.value[3] / 255 * (barWidth - 4), alphaBarY - 1, 4, 13, ZRenderLib.WHITE)

        if (Utils.isMouseover(mx, my, barX, alphaBarY, barWidth, barHeight) && Utils.isLeftMouseButtonClicked()) {
            option.old = JSON.parse(JSON.stringify(option.value))
            option.alphaClicked = true
        }

        if (option.alphaClicked && Utils.isLeftMouseButtonClicked(true)) {
            option.value[3] = Math.max(0, Math.min(255, (mx - barX) / barWidth * 255))
            Utils.UpdateColorPickerHexCodeText(option)
        } else {
            if (option.alphaClicked) {
                option.changed = true
            }
            option.alphaClicked = false
        }
    }

    // Draw main color area white background
    ZRenderLib.drawRect(drawContext, x - 1, y - 1, colorAreaWidth + 2, colorAreaHeight + 2, Variables.globalColors.primary)
    ZRenderLib.drawRect(drawContext, x, y, colorAreaWidth, colorAreaHeight, ZRenderLib.WHITE)

    // Draw main color area
    ZRenderLib.drawGradient(
        drawContext,
        x, y, colorAreaWidth, colorAreaHeight,
        ZRenderLib.WHITE,
        option.extraPersistent.hueColor,
        ZRenderLib.BLACK,
        ZRenderLib.BLACK,
        ZRenderLib.GradientDirection.TOP_LEFT_TO_BOTTOM_RIGHT,
    )

    // Draw main color area cursor outline
    Utils.drawOutline(drawContext, x + colorAreaWidth - option.extraPersistent.xDif * colorAreaWidth - 4, y + colorAreaHeight - option.extraPersistent.yDif * colorAreaHeight - 4, 8, 8, ZRenderLib.BLACK)
    Utils.drawOutline(drawContext, x + colorAreaWidth - option.extraPersistent.xDif * colorAreaWidth - 3, y + colorAreaHeight - option.extraPersistent.yDif * colorAreaHeight - 3, 6, 6, ZRenderLib.WHITE)

    if (Utils.isMouseover(mx, my, x, y, colorAreaWidth, colorAreaHeight) && Utils.isLeftMouseButtonClicked()) {
        option.old = JSON.parse(JSON.stringify(option.value))
        option.brightnessClicked = true
    }

    if (option.brightnessClicked && Utils.isLeftMouseButtonClicked(true)) {
        option.extraPersistent.xDif = (x + colorAreaWidth - Math.max(x, Math.min(mx, x + colorAreaWidth))) / colorAreaWidth
        option.extraPersistent.yDif = (y + colorAreaHeight - Math.max(y, Math.min(my, y + colorAreaHeight))) / colorAreaHeight
        option.value = [
            Math.min(255, Math.max(0, option.extraPersistent.value[0] + (255 - option.extraPersistent.value[0]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
            Math.min(255, Math.max(0, option.extraPersistent.value[1] + (255 - option.extraPersistent.value[1]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
            Math.min(255, Math.max(0, option.extraPersistent.value[2] + (255 - option.extraPersistent.value[2]) * option.extraPersistent.xDif)) * option.extraPersistent.yDif,
            alpha,
        ]
        Utils.UpdateColorPickerHexCodeText(option)
    } else {
        if (option.brightnessClicked) {
            option.changed = true
        }
        option.brightnessClicked = false
    }

    const hexCode = Utils.GetColorPickerHexCode(option)
    const hexInputWidth = ZRenderLib.getStringWidth(hexCode) + 8
    if (!Utils.getInput(option)) {
        Utils.setInput(option, new Utils.TextInput("Enter Hex...", false, false, false))
        Utils.UpdateColorPickerHexCodeText(option)
        let toChange = option
        Utils.getInput(option).onGuiKey((text) => {
            const textU = text.replace("#", "")
            const hexDigits = ChatLib.removeFormatting(textU).toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, option.extra.allowAlpha ? 8 : 6)
            text = "#" + hexDigits
            Utils.getInput(option).text = text

            if (hexDigits.length >= 6) {
                let rgb = Utils.hexToRgbArray(text)
                let alpha = 255
                if (option.extra.allowAlpha) {
                    alpha = hexDigits.length == 8 ? rgb[3] : (toChange.value[3] ?? 255)
                }
                toChange.value = [
                    rgb[0],
                    rgb[1],
                    rgb[2],
                    alpha,
                ]
            }
        })

        const onExit = (text) => {
            Utils.ResetColorPickerFromRGB(option, option.value)
            settingsObject.callOnChanged(option)
            option.old = null
        }
        Utils.getInput(option).onExit(onExit)
        Utils.getInput(option).onEnter(onExit)
    }

    if (Utils.isLeftMouseButtonClicked(true) && !mouseOver) {
        Utils.getInput(option).callOnExit()
    }
    if (mouseOver && Utils.isElementClicked(`${option.varname}-input`)) {
        if (!Utils.getInput(option).isActive) {
            option.old = JSON.parse(JSON.stringify(option.value))
        }
        Utils.getInput(option).isActive = true
    }

    // Draw hex code input box
    ZRenderLib.drawRoundedRect(drawContext, barX - insetSpacing, hexInputY - insetSpacing, Math.min(hexInputWidth, Math.max(80, Utils.getInput(option).getWidth() + 8)) + doubleInsetSpacing, 14 + doubleInsetSpacing, 4, Variables.globalColors.primary)
    ZRenderLib.drawRoundedRect(drawContext, barX, hexInputY, Math.min(hexInputWidth, Math.max(80, Utils.getInput(option).getWidth() + 8)), 14, 3, Variables.globalColors.dark)
    Utils.getInput(option).draw(drawContext, barX + 3, hexInputY + 1, hexInputWidth, 12)
}

export const drawButton = (drawContext, mx, my, x, y, width, option, mouseOver) => {
    const label = option.placeholder || "Click"
    const labelWidth = ZRenderLib.getStringWidth(label)
    const buttonWidth = Math.max(Math.min(labelWidth + 8, width), 64)
    const buttonX = x + 8
    const buttonY = y - 14
    const buttonHeight = 16
    const textX = buttonX + (buttonWidth - labelWidth) / 2
    const textY = buttonY + 4

    const colors = Variables.globalColors
    const isHover = Utils.isMouseover(mx, my, buttonX, buttonY, buttonWidth, buttonHeight)
    const buttonColor = isHover ? colors.light : colors.primary
    option.hovered = isHover

    // Draw button with outline
    ZRenderLib.drawRoundedRect(drawContext, buttonX - insetSpacing, buttonY - insetSpacing, buttonWidth + doubleInsetSpacing, buttonHeight + doubleInsetSpacing, 4, colors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, buttonX, buttonY, buttonWidth, buttonHeight, 3, buttonColor)

    // Draw button label
    ZRenderLib.drawGUIString(drawContext, label, textX, textY, colors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)

    // Handle click
    if (mouseOver && Utils.isElementClicked(`${option.varname}-button`) && option.onPress) {
        option.onPress(option)
    }
}

export const drawSlider = (drawContext, mx, my, x, y, option, settingsObject, mouseOver, width, drawTooltip) => {
    const sliderHeight = 12
    const handleWidth = 10

    if (option.getPreview) {
        drawItemPreview(drawContext, mx, my, x - 3, y - (itemPreviewSize - sliderHeight) / 2, option, option.varname)
        x += itemPreviewWidth
    }

    const [minVal, maxVal] = option.options
    const dif = maxVal - minVal
    const valueRatio = (option.value - minVal) / dif

    // Cache colors and settings
    const colors = Variables.globalColors
    const primaryColor = colors.primary
    const tertiaryColor = colors.tertiary
    const lightColor = colors.light
    const textShadow = Variables.globalConfig.globalTextShadow

    // Draw min/max labels
    const minWidth = ZRenderLib.getStringWidth(minVal.toString())
    ZRenderLib.drawGUIString(drawContext, `${minVal}`, x - 3, y + 2, colors.text, 1, false, textShadow, 512)
    ZRenderLib.drawGUIString(drawContext, `${maxVal}`, x + minWidth + width + 3, y + 2, colors.text, 1, false, textShadow, 512)

    const trackX = x + minWidth
    const filledWidth = valueRatio * width
    const handleX = trackX + valueRatio * (width - handleWidth)

    // Draw track background
    ZRenderLib.drawRoundedRect(drawContext, trackX - insetSpacing, y - insetSpacing, width + doubleInsetSpacing, sliderHeight + doubleInsetSpacing, 3, tertiaryColor)
    ZRenderLib.drawRoundedRect(drawContext, trackX, y, width, sliderHeight, 2, lightColor)

    // Draw filled track
    ZRenderLib.drawRoundedRect(drawContext, trackX - insetSpacing, y - insetSpacing, filledWidth + doubleInsetSpacing, sliderHeight + doubleInsetSpacing, 3, tertiaryColor)
    ZRenderLib.drawRoundedRect(drawContext, trackX, y, filledWidth, sliderHeight, 2, primaryColor)

    // Draw handle
    const handleY = y - 0.5
    const handleH = sliderHeight + 1
    ZRenderLib.drawRoundedRect(drawContext, handleX - insetSpacing, handleY - insetSpacing, handleWidth + doubleInsetSpacing, handleH + doubleInsetSpacing, 3, tertiaryColor)
    ZRenderLib.drawRoundedRect(drawContext, handleX, handleY, handleWidth, handleH, 2, ZRenderLib.WHITE)

    // Handle click to start dragging
    if (Utils.isMouseover(mx, my, trackX - 1, y, width + 2, sliderHeight) && Utils.isLeftMouseButtonClicked()) {
        option.old = JSON.parse(JSON.stringify(option.value))
        option.clicked = true
    }

    const normalizeValue = (value, bypassClamp = false) => {
        value = option.extra.isDecimal
            ? parseFloat(value.toFixed(option.extra.decimalPlaces))
            : Math.round(value / option.extra.increment) * option.extra.increment

        return bypassClamp ? value : Math.max(minVal, Math.min(maxVal, value))
    }

    // Handle dragging
    if (option.clicked && Utils.isLeftMouseButtonClicked(true)) {
        option.value = normalizeValue((mx - trackX) / width * dif + minVal)
        drawTooltip({
            line: `${Math.floor(option.value * width) / width}${option.extra.isPercent ? "%" : ""}`,
            x: mx,
            y: y,
        })
        Utils.UpdateInputFieldText(option, `${option.value}${option.extra.isPercent ? "%" : ""}`)
    } else if (option.clicked) {
        option.changed = true
        option.clicked = false
    }

    // Initialize input field
    let input = Utils.getInput(option)
    if (!input) {
        input = new Utils.TextInput("...", true, true, false)
        Utils.setInput(option, input)
        input.text = `${option.value}${option.extra.isPercent ? "%" : ""}`

        input.onGuiKey((text) => input.text = `${text}`)

        const onExit = (text) => {
            const oldValue = option.value
            option.value = normalizeValue(parseFloat(text) || 0)
            input.setText(`${option.value}${option.extra.isPercent ? "%" : ""}`)
            settingsObject.callOnChanged(option, oldValue)
        }
        input.onExit(onExit)
        input.onEnter(onExit)
    }

    // Handle input activation
    if (input.isActive) {
        if (Utils.isLeftMouseButtonClicked(true) && !mouseOver) {
            input.callOnExit()
        }
    } else if (mouseOver && Utils.isElementClicked(`${option.varname}-input`)) {
        input.isActive = true
    }

    // Draw input box
    const maximumValueWidth = ZRenderLib.getStringWidth(maxVal) + 8
    const currentValueWidth = ZRenderLib.getStringWidth(input.text || "...") + 8
    const inputBoxX = x + width + minWidth + maximumValueWidth + 4
    option.hovered = Utils.isMouseover(mx, my, trackX - 1, y, width + 2, sliderHeight) || Utils.isMouseover(mx, my, inputBoxX - 1, y, currentValueWidth, sliderHeight)

    ZRenderLib.drawRoundedRect(drawContext, inputBoxX - 1 - insetSpacing, y - insetSpacing, currentValueWidth + doubleInsetSpacing, sliderHeight + doubleInsetSpacing, 4, tertiaryColor)
    ZRenderLib.drawRoundedRect(drawContext, inputBoxX - 1, y, currentValueWidth, sliderHeight, 3, primaryColor)
    input.draw(drawContext, inputBoxX + 1, y + 0.5, currentValueWidth, sliderHeight)
}
export const getDropdownWidth = (option) => Math.max(80, Utils.getLongest(option.options).width + 24)

const getDropdownRowCount = (option) => {
    let rowCount = 0
    option.options.forEach(str => {
        if (isSearchFilteredOut(option, str)) return
        rowCount++
    })
    return rowCount
}

export const drawDropdown = (drawContext, mx, my, x, y, option, mouseOver) => {
    const progress = getMenuProgress(option)
    const isOpen = isMenuOpen(option)
    const rowCount = getDropdownRowCount(option)
    const hasHiddenRows = rowCount < option.options.length
    const w = getDropdownWidth(option)

    // Draw option outline
    ZRenderLib.drawRoundedRect(drawContext, x - insetSpacing, y - insetSpacing, w + doubleInsetSpacing, 16 * (isOpen ? rowCount + 1 : 1) * (progress || 1) + doubleInsetSpacing, 4, Variables.globalColors.tertiary)

    // Draw main dropdown box and selected option
    let mainFlatCorners = isOpen ? ZRenderLib.BOTTOM_FLAT_CORNERS : ZRenderLib.FlattenRoundedRectCorner.NONE
    ZRenderLib.drawRoundedRect(drawContext, x, y, w, 16, 3, Variables.globalColors.primary, mainFlatCorners)
    ZRenderLib.drawGUIString(drawContext, option.extra.selection ? option.value : option.options[option.value ?? 0], x + 4, y + 4, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
    ZRenderLib.drawGUIString(drawContext, isOpen && !hasHiddenRows ? "▲" : "▼", x + w - 8, y + 4, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)

    option.hovered = Utils.isMouseover(mx, my, x, y, w, 16)
    if (isOpen || progress) {
        let ii = 1
        option.options.forEach((str, i) => {
            if (isSearchFilteredOut(option, str)) return
            let mOver = isOpen && Utils.isMouseover(mx, my, x, y + ii * 16 * progress, w, 16)
            if (mOver && Utils.isElementClicked(`${option.varname}-option-${i}`)) {
                option.value = option.extra.selection ? str : i
                option.time = Date.now()
                option.progress = 1
                option.changed = true
            }
            if (mOver) {
                option.hovered = true
            }

            // Draw option background
            let hoverColor = null
            if (progress > 0.9 && mOver) {
                hoverColor = Variables.globalColors.light
            } else {
                hoverColor = Variables.globalColors.dark
            }

            let itemFlatCorners = (ii == rowCount) ? ZRenderLib.TOP_FLAT_CORNERS : ZRenderLib.ALL_FLAT_CORNERS
            ZRenderLib.drawRoundedRect(drawContext, x, y + ii * 16 * progress, w, 16, 4, hoverColor, itemFlatCorners)

            // Draw divider line
            ZRenderLib.drawRect(drawContext, x, y + ii * 16 * progress, w, 1, Variables.globalColors.primary)

            // Draw currently selected square
            if ((option.extra.selection && option.value == str) || (!option.extra.selection && option.value == i)) {
                ZRenderLib.drawRoundedRect(drawContext, x + 3, y + 3 + ii * 16 * progress, 10, 10, 3, Variables.globalColors.primary)
                ZRenderLib.drawGUIString(drawContext, "§l✓", x + 6, y + 3 + ii * 16 * progress, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
            }

            // Draw option text
            if (progress > 0.9) {
                drawSearchHighlight(drawContext, option, str, x + 16, y + 5 + ii * 16 * progress)
                ZRenderLib.drawGUIString(drawContext, str, x + 16, y + 5 + ii * 16 * progress, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
            }
            ii++
        })
    }

    if (mouseOver && Utils.isElementClicked(`${option.varname}-dropdown`)) {
        toggleMenu(option, hasHiddenRows)
    }
}

export const isKeybindActiveInMenus = (option) => {
    return option.extra.showActivateInMenusToggle ? option.extraPersistent.activateInMenus : option.extra.activateInMenus
}
export const setupKeybind = (option, settingsObject) => {
    if (!Utils.getInput(option)) {
        Utils.setInput(option, new Utils.KeybindInput(
            option.placeholder,
            option.value,
            option.extraPersistent.isMouseKey,
            option.extraPersistent.modifiers,
            isKeybindActiveInMenus(option),
            option.onPress,
        ))

        Utils.getInput(option).onChanged((keyName, isMouseKey, modifiers) => {
            option.old = JSON.parse(JSON.stringify(option.value))
            option.value = keyName
            option.extraPersistent.isMouseKey = isMouseKey
            option.extraPersistent.modifiers = modifiers
            settingsObject.callOnChanged(option)
        })
        option.isSetup = true
    }
}
export const drawKeybind = (drawContext, mx, my, x, y, width, option, settingsObject, mouseOver) => {
    const textWidth = Math.min(width, Utils.getInput(option).getWidth() + 8)
    option.hovered = Utils.isMouseover(mx, my, x, y, textWidth, 16)

    let isToggleHovered = false
    if (option.extra.showActivateInMenusToggle) {
        const toggleWidth = 32
        const toggleHeight = 10
        const toggleX = x
        const toggleY = y + 20 + doubleInsetSpacing
        const toggleTextX = x + toggleWidth + doubleInsetSpacing + 2
        const toggleTextY = toggleY + 1
        isToggleHovered = Utils.isMouseover(mx, my, toggleX, toggleY, toggleWidth, toggleHeight)

        if (!option.time) {
            option.time = Date.now()
            option.progress = toggleWidth - 12
        }
        _drawSwitch(drawContext, toggleX, toggleY, toggleWidth, toggleHeight, option.extraPersistent.activateInMenus, option.progress, option.time)
        ZRenderLib.drawGUIString(drawContext, "Trigger in Menus?", toggleTextX, toggleTextY, Variables.globalColors.secondaryText, 1, false, Variables.globalConfig.globalTextShadow, 512)
        if (isToggleHovered && Utils.isElementClicked(`${option.varname}-toggle`)) {
            option.extraPersistent.activateInMenus = !option.extraPersistent.activateInMenus
            option.time = Date.now()
            option.progress = 0
            option.changed = true
            Utils.getInput(option).activateInMenus = option.extraPersistent.activateInMenus
        }
    }

    if (Utils.getInput(option).isActive) {
        if (Utils.isLeftMouseButtonClicked(true) && !mouseOver) {
            Utils.getInput(option).callOnChanged()
        }
    } else {
        if ((mouseOver && !isToggleHovered) && Utils.isElementClicked(`${option.varname}-input`)) {
            Utils.getInput(option).isActive = true
        }
    }

    ZRenderLib.drawRoundedRect(drawContext, x - insetSpacing, y - insetSpacing, textWidth + doubleInsetSpacing, 16 + doubleInsetSpacing, 4, Variables.globalColors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, x, y, textWidth, 16, 3, Variables.globalColors.primary)
    Utils.getInput(option).draw(drawContext, x + 2, y + 2)
}

const getOptionNames = (optionList) => {
    const names = []
    optionList.forEach(opt => {
        names.push(opt[0])
    })
    return names
}

export const drawList = (drawContext, mx, my, x, y, option, mouseOver) => {
    let linePrefix = ""
    let linePrefixWidth = 0
    const lineOffsetX = 1 + 4
    if (option.extra.lineIndices) {
        let maxIndexNum = 1
        option.options.forEach(opt => {
            if (option.value[opt[1]] != null) {
                maxIndexNum++
            }
        })
        linePrefixWidth = ZRenderLib.getStringWidth(`${maxIndexNum} §8| §r`)
    } else {
        linePrefix = "= "
        linePrefixWidth = ZRenderLib.getStringWidth(linePrefix)
    }
    const width = Math.max(116, Utils.getLongest(getOptionNames(option.options)).width + (2 * lineOffsetX) + 8 + linePrefixWidth)
    const height = option.options.length * 12 + 4 + 4 + 6
    y -= 8
    option.hovered = Utils.isMouseover(mx, my, x, y, width, height)

    ZRenderLib.drawRect(drawContext, x, y, width, height, Variables.globalColors.primary)
    ZRenderLib.drawRect(drawContext, x + 1, y + 1, width - 2, height - 2, Variables.globalColors.dark)

    const addButtonX = x + width - 10
    const addButtonY = y + 4
    const addOptions = []
    const activeOptions = []
    option.options.forEach(opt => {
        if (option.value[opt[1]] == null) {
            addOptions.push(opt)
        } else {
            activeOptions.push(opt)
        }
    })
    activeOptions.sort((a, b) => option.value[a[1]] - option.value[b[1]])
    activeOptions.forEach((opt, index) => {
        option.value[opt[1]] = index
    })
    const isOverLimit = option.extra.maxLength != null && activeOptions.length >= option.extra.maxLength

    if (addOptions.length == 0) {
        option.addMenuOpen = false
    } else if (!isOverLimit) {
        ZRenderLib.drawGUIString(drawContext, "+", addButtonX, addButtonY, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
    }

    activeOptions.forEach(arr => {
        let rY = y + 3 + (option.value[arr[1]] + 1) * 12

        // Hover hightlight
        if (Utils.isMouseover(mx, my, x + 1, rY - 2, width - 2, 12)) {
            ZRenderLib.drawRect(drawContext, x + 1, rY - 2, width - 2, 12, Variables.globalColors.light)
        }

        // Lines
        if (option.clicked?.[0] != arr[0]) {
            let realLinePrefix = option.extra.lineIndices ? `${option.value[arr[1]] + 1} §8| §r` : linePrefix
            drawSearchHighlight(drawContext, option, arr[0], x + lineOffsetX + ZRenderLib.getStringWidth(realLinePrefix), rY)
            ZRenderLib.drawGUIString(drawContext, `${realLinePrefix}${arr[0]}`, x + lineOffsetX, rY, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
            ZRenderLib.drawGUIString(drawContext, "⤬", x + width - 10, rY, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
        }

        if (!option.addMenuOpen && Utils.isMouseover(mx, my, x + 1, rY - 2, width - 2, 12)) {
            if (!option.clicked) {
                if (Utils.isMouseover(mx, my, x + width - 12, rY - 1, 10, 10)) {
                    if (Utils.isElementClicked(`${option.varname}-remove-${arr[1]}`)) {
                        option.old = JSON.parse(JSON.stringify(option.value))
                        const isCustom = option.placeholder && !(arr[1] in option.placeholder)
                        if (isCustom) {
                            Utils.RemoveOptionByVarName(option.options, arr[1])
                            delete option.value[arr[1]]
                        } else {
                            for (let key in option.value) {
                                if (option.value[key] > option.value[arr[1]]) {
                                    option.value[key] -= 1
                                }
                            }
                            option.value[arr[1]] = null
                        }
                        option.changed = true
                    }
                } else if (Utils.isLeftMouseButtonClicked()) {
                    option.old = JSON.parse(JSON.stringify(option.value))
                    option.clicked = arr
                }
            } else {
                const tempValue = option.value[option.clicked[1]]
                option.value[option.clicked[1]] = option.value[arr[1]]
                option.value[arr[1]] = tempValue
            }
        }

        if (option.clicked && !Utils.isLeftMouseButtonClicked(true)) {
            if (option.clicked) {
                option.changed = true
            }
            option.clicked = null
        }
    })
    if (option.clicked) {
        ZRenderLib.drawGUIString(drawContext, option.clicked[0], mx, my - 10, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
    }

    if (option.addMenuOpen) {
        let i = 0
        ZRenderLib.drawRect(drawContext, x + 1, y + 1, width - 2, 12 * (option.options.length + 1), Variables.globalColors.dark)
        ZRenderLib.drawGUIString(drawContext, "Click to Add...", x + 4, y + 4, Variables.globalColors.secondaryText, 1, false, Variables.globalConfig.globalTextShadow, 512)
        if (addOptions.length == 0) {
            option.addMenuOpen = false
        }
        addOptions.forEach(arr => {
            let optionBoxX = x + 1
            let optionBoxY = y + i * 12 + 13
            let optionBoxWidth = width - 2
            let optionBoxHeight = 11

            // Border lines
            ZRenderLib.drawRect(drawContext, optionBoxX, optionBoxY, optionBoxWidth, optionBoxHeight + 2, Variables.globalColors.tertiary)
            ZRenderLib.drawRect(drawContext, optionBoxX + 1, optionBoxY + 1, optionBoxWidth - 2, optionBoxHeight, Variables.globalColors.dark)

            // Hover highlight
            if (Utils.isMouseover(mx, my, optionBoxX + 1, optionBoxY + 1, optionBoxWidth - 2, optionBoxHeight)) {
                ZRenderLib.drawRect(drawContext, optionBoxX + 1, optionBoxY + 1, optionBoxWidth - 2, optionBoxHeight, Variables.globalColors.light)
                if (!isOverLimit && Utils.isElementClicked(`${option.varname}-add-${arr[1]}`)) {
                    option.old = JSON.parse(JSON.stringify(option.value))
                    option.value[arr[1]] = activeOptions.length
                    option.changed = true
                }
            }

            // Lines
            drawSearchHighlight(drawContext, option, arr[0], optionBoxX + 4 + ZRenderLib.getStringWidth("+ "), optionBoxY + 2)
            ZRenderLib.drawGUIString(drawContext, `+ ${arr[0]}`, optionBoxX + 4, optionBoxY + 2, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
            i++
        })
    }

    if (!option.addMenuOpen && Utils.isMouseover(mx, my, addButtonX - 2.5, addButtonY - 1, 10, 10) && addOptions.length > 0) {
        ZRenderLib.drawRectRGBA(drawContext, addButtonX - 2.5, addButtonY - 1, 10, 10, 255, 255, 255, 100)
        if (Utils.isElementClicked(`${option.varname}-addMenu`)) {
            option.addMenuOpen = true
        }
    } else if (Utils.isLeftMouseButtonClicked(false, true)) {
        option.addMenuOpen = false
    }

    if (!option.extra.editable) return

    const TryAddNewListValue = () => {
        if (isOverLimit) return
        const newValue = Utils.getInput(option).text
        if (newValue == "") return
        if (getOptionNames(option.options).includes(newValue)) return
        Utils.getInput(option).setText("")

        option.old = JSON.parse(JSON.stringify(option.value))
        option.options.push([newValue, newValue])
        option.value[newValue] = activeOptions.length
        option.changed = true
    }

    if (!Utils.getInput(option)) {
        Utils.setInput(option, new Utils.TextInput("Type here...", true, false, false))
        Utils.getInput(option).onGuiKey((text) => {
            Utils.getInput(option).text = text
        })

        Utils.getInput(option).onEnter((text) => {
            option.isAddRequested = true
        })
    }
    if (option.isAddRequested) {
        option.isAddRequested = false
        TryAddNewListValue()
    }

    const buttonLabel = "Add"
    const buttonLabelWidth = ZRenderLib.getStringWidth(buttonLabel)
    const buttonWidth = Math.max(Math.min(buttonLabelWidth + 8, width), 16)
    const buttonHeight = 16
    const buttonX = x + 1
    const buttonY = y + height + 1 + 5
    const buttonTextX = buttonX + (buttonWidth - buttonLabelWidth) / 2
    const buttonTextY = buttonY + 4
    const isButtonHover = !isOverLimit && Utils.isMouseover(mx, my, buttonX, buttonY, buttonWidth, buttonHeight)
    const buttonColor = isOverLimit
        ? Variables.globalColors.dark
        : (isButtonHover ? Variables.globalColors.light : Variables.globalColors.primary)
    const buttonTextColor = isOverLimit ? Variables.globalColors.secondaryText : Variables.globalColors.text
    ZRenderLib.drawRoundedRect(drawContext, buttonX - insetSpacing, buttonY - insetSpacing, buttonWidth + doubleInsetSpacing, buttonHeight + doubleInsetSpacing, 4, Variables.globalColors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, buttonX, buttonY, buttonWidth, buttonHeight, 3, buttonColor)
    ZRenderLib.drawGUIString(drawContext, buttonLabel, buttonTextX, buttonTextY, buttonTextColor, 1, false, Variables.globalConfig.globalTextShadow, 512)

    if (isButtonHover && Utils.isElementClicked(`${option.varname}-addButton`)) {
        TryAddNewListValue()
    }

    const textBoxX = x + 1 + buttonWidth + 8
    const textBoxY = buttonY + 1
    const textBoxWidth = Math.min(width, Math.max(80, Utils.getInput(option).getWidth() + 8))
    const textBoxHeight = 14
    const isTextBoxHover = !isOverLimit && Utils.isMouseover(mx, my, textBoxX, textBoxY, textBoxWidth, textBoxHeight)
    if (isButtonHover || isTextBoxHover) {
        option.hovered = true
    }

    if (isOverLimit) {
        if (Utils.getInput(option).isActive) {
            Utils.getInput(option).callOnExit()
        }
    } else if (Utils.getInput(option).isActive) {
        if (Utils.isLeftMouseButtonClicked(true) && !isTextBoxHover) {
            Utils.getInput(option).callOnExit()
        }
    } else if (isTextBoxHover) {
        if (Utils.isElementClicked(`${option.varname}-input`)) {
            Utils.getInput(option).isActive = true
        }
    }

    const textBoxOuterColor = isOverLimit ? Variables.globalColors.dark : Variables.globalColors.primary
    ZRenderLib.drawRoundedRect(drawContext, textBoxX - insetSpacing, textBoxY - insetSpacing, textBoxWidth + doubleInsetSpacing, textBoxHeight + doubleInsetSpacing, 4, textBoxOuterColor)
    ZRenderLib.drawRoundedRect(drawContext, textBoxX, textBoxY, textBoxWidth, textBoxHeight, 3, Variables.globalColors.dark)
    Utils.getInput(option).draw(drawContext, textBoxX + 2, textBoxY + 1, width, 12)
}
const NOTE_WRAP_WIDTH = 180
const NOTE_PREFIX = "§7"

const getListNotes = (option) => {
    if (!option.extra || !option.extra.notes) return null
    if (!option.extraPersistent) {
        option.extraPersistent = {}
    }
    if (!option.extraPersistent.notes) {
        option.extraPersistent.notes = {}
    }
    return option.extraPersistent.notes
}

const getNoteLines = (note) => {
    if (!note) return []
    return Utils.splitIntoLines(note, NOTE_WRAP_WIDTH)
}

export const getUnorderedListNote = (option, value) => {
    const notes = getListNotes(option)
    if (!notes) return null
    if (notes.hasOwnProperty(value)) return notes[value]
    const lowerValue = `${value}`.toLowerCase()
    for (let noteKey in notes) {
        if (noteKey.toLowerCase() == lowerValue) return notes[noteKey]
    }
    return null
}

export const setUnorderedListNote = (option, value, note) => {
    const notes = getListNotes(option)
    if (!notes) return
    const trimmed = `${note ?? ""}`.trim()
    if (trimmed == "") {
        delete notes[value]
    } else {
        notes[value] = trimmed
    }
    option.changed = true
}

export const replaceUnorderedListValue = (option, value, newValue) => {
    const index = option.value.indexOf(value)
    if (index == -1 || value == newValue) return

    const note = getUnorderedListNote(option, value)
    const isDuplicate = option.value.includes(newValue)
    if (isDuplicate) {
        option.value.splice(index, 1)
    } else {
        option.value[index] = newValue
    }
    if (option.noteTarget == value) {
        option.noteTarget = newValue
    }
    if (!note) return

    const notes = getListNotes(option)
    delete notes[value]
    if (isDuplicate && notes[newValue] && notes[newValue] != note) {
        notes[newValue] = `${notes[newValue]} ${note}`
    } else {
        notes[newValue] = note
    }
}

export const getUnorderedListLineCount = (option) => {
    const combinedList = new Set([...option.options, ...option.value])
    if (!getListNotes(option)) return combinedList.size
    let lineCount = 0
    combinedList.forEach(value => {
        lineCount += 1 + getNoteLines(getUnorderedListNote(option, value)).length
    })
    return lineCount
}

export const drawUnorderedList = (drawContext, mx, my, x, y, width, option, mouseOver, drawTooltip) => {
    const notesEnabled = !!getListNotes(option)
    const TryAddNewListValue = () => {
        const inputText = Utils.getInput(option).text
        const newValue = option.extra.trim ? inputText.trim() : inputText
        if (notesEnabled && option.noteTarget != null) {
            option.old = JSON.parse(JSON.stringify(option.value))
            setUnorderedListNote(option, option.noteTarget, newValue)
            option.noteTarget = null
            Utils.getInput(option).setText("")
            return
        }
        if (newValue == "") return
        if (option.value.includes(newValue)) return
        Utils.getInput(option).setText("")
        option.old = JSON.parse(JSON.stringify(option.value))
        option.value.push(newValue)
        option.changed = true
    }
    if (!Utils.getInput(option)) {
        Utils.setInput(option, new Utils.TextInput("Type here...", true, false, false))
        Utils.getInput(option).onGuiKey((text) => {
            const shouldUppercase = option.extra.uppercase && option.noteTarget == null
            Utils.getInput(option).text = shouldUppercase ? text.toUpperCase() : text
        })

        Utils.getInput(option).onEnter((text) => {
            TryAddNewListValue()
        })
    }

    const combinedList = new Set([...option.options, ...option.value])
    const linePrefix = "- "
    const lineOffsetX = 1 + 4
    const lineOffsetY = 1 + 2
    const minimumContentWidth = notesEnabled ? NOTE_WRAP_WIDTH + 2 * lineOffsetX + 8 : 0
    const boxWidth = Math.max(116, minimumContentWidth, Math.min(width - 2, Utils.getLongest([...combinedList]).width + (2 * lineOffsetX) + 8 + ZRenderLib.getStringWidth(linePrefix)))
    const totalLines = notesEnabled ? getUnorderedListLineCount(option) : combinedList.size
    const height = Math.max(option.extra.minimumHeight * 12, totalLines * 12 + 2)
    y -= 8
    option.hovered = Utils.isMouseover(mx, my, x, y, boxWidth, height)

    // Background
    ZRenderLib.drawRect(drawContext, x, y, boxWidth, height, Variables.globalColors.primary)
    ZRenderLib.drawRect(drawContext, x + 1, y + 1, boxWidth - 2, height - 2, Variables.globalColors.dark)

    let lineIndex = 0
    option.value.forEach((line, index) => {
        let rY = y + lineIndex * 12 + lineOffsetY
        let noteLines = notesEnabled ? getNoteLines(getUnorderedListNote(option, line)) : []
        let rowHeight = 12 * (1 + noteLines.length)
        lineIndex += 1 + noteLines.length

        // Hover hightlight
        let isRowHover = Utils.isMouseover(mx, my, x + 1, rY - 2, boxWidth - 2, rowHeight)
        let isRemoveHover = Utils.isMouseover(mx, my, x + boxWidth - 12, rY - 1, 10, 10)
        let isSelected = notesEnabled && option.noteTarget == line
        let lineError = option.extra.getLineError ? option.extra.getLineError(line) : null

        if (isRowHover || isSelected) {
            ZRenderLib.drawRect(drawContext, x + 1, rY - 2, boxWidth - 2, rowHeight, Variables.globalColors.light)
        }

        if (lineError && isRowHover) {
            drawTooltip({
                line: lineError,
                x: mx + 4,
                y: my - 8,
            })
        }

        // Lines
        ZRenderLib.drawGUIString(drawContext, `${linePrefix}${line}`, x + lineOffsetX, rY, lineError ? ZRenderLib.RED : Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, boxWidth - 18)
        ZRenderLib.drawGUIString(drawContext, "⤬", x + boxWidth - 10, rY, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
        noteLines.forEach((noteLine, noteIndex) => {
            ZRenderLib.drawGUIString(drawContext, `${NOTE_PREFIX}${noteLine}`, x + lineOffsetX + ZRenderLib.getStringWidth(linePrefix), rY + 12 * (noteIndex + 1), Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, boxWidth - 18)
        })

        // X Button
        if (isRemoveHover) {
            if (Utils.isElementClicked(`${option.varname}-remove-${line}`)) {
                option.old = JSON.parse(JSON.stringify(option.value))
                option.value.splice(index, 1)
                if (notesEnabled) {
                    setUnorderedListNote(option, line, "")
                    if (option.noteTarget == line) {
                        option.noteTarget = null
                    }
                }
                option.changed = true
            }
        } else if (notesEnabled && isRowHover && option.extra.editable) {
            if (Utils.isElementClicked(`${option.varname}-note-${line}`)) {
                if (option.noteTarget == line) {
                    option.noteTarget = null
                    Utils.getInput(option).setText("")
                } else {
                    option.noteTarget = line
                    Utils.getInput(option).setText(getUnorderedListNote(option, line) || "")
                }
            }
        }
    })

    if (!option.extra.editable) return

    const buttonLabel = notesEnabled && option.noteTarget != null ? "Save Note" : "Add"
    const buttonLabelWidth = ZRenderLib.getStringWidth(buttonLabel)
    const buttonWidth = Math.max(Math.min(buttonLabelWidth + 8, boxWidth), 16)
    const buttonHeight = 16
    const buttonX = x + 1
    const buttonY = y + height + 1 + 5
    const buttonTextX = buttonX + (buttonWidth - buttonLabelWidth) / 2
    const buttonTextY = buttonY + 4
    const isButtonHover = Utils.isMouseover(mx, my, buttonX, buttonY, buttonWidth, buttonHeight)
    const buttonColor = isButtonHover ? Variables.globalColors.light : Variables.globalColors.primary
    ZRenderLib.drawRoundedRect(drawContext, buttonX - insetSpacing, buttonY - insetSpacing, buttonWidth + doubleInsetSpacing, buttonHeight + doubleInsetSpacing, 4, Variables.globalColors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, buttonX, buttonY, buttonWidth, buttonHeight, 3, buttonColor)
    ZRenderLib.drawGUIString(drawContext, buttonLabel, buttonTextX, buttonTextY, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)

    if (isButtonHover && Utils.isElementClicked(`${option.varname}-addButton`)) {
        TryAddNewListValue()
    }

    const textBoxX = x + 1 + buttonWidth + 8
    const textBoxY = buttonY + 1
    const textBoxWidth = Math.min(boxWidth, Math.max(80, Utils.getInput(option).getWidth() + 8))
    const textBoxHeight = 14
    const isTextBoxHover = Utils.isMouseover(mx, my, textBoxX, textBoxY, textBoxWidth, textBoxHeight)
    if (isButtonHover || isTextBoxHover) {
        option.hovered = true
    }

    if (Utils.getInput(option).isActive) {
        if (Utils.isLeftMouseButtonClicked(true) && !isTextBoxHover) {
            Utils.getInput(option).callOnExit()
        }
    } else if (isTextBoxHover) {
        if (Utils.isElementClicked(`${option.varname}-input`)) {
            Utils.getInput(option).isActive = true
        }
    }

    ZRenderLib.drawRoundedRect(drawContext, textBoxX - insetSpacing, textBoxY - insetSpacing, textBoxWidth + doubleInsetSpacing, textBoxHeight + doubleInsetSpacing, 4, Variables.globalColors.primary)
    ZRenderLib.drawRoundedRect(drawContext, textBoxX, textBoxY, textBoxWidth, textBoxHeight, 3, Variables.globalColors.dark)
    Utils.getInput(option).draw(drawContext, textBoxX + 2, textBoxY + 1, boxWidth, 12)
}
export const drawHud = (drawContext, mx, my, x, y, width, option, mouseOver, config) => {
    const hud = Hud.getHudForOption(option)
    if (!hud) return
    const colors = Variables.globalColors
    const textShadow = Variables.globalConfig.globalTextShadow
    const label = "Edit Position"
    const labelWidth = ZRenderLib.getStringWidth(label)
    const buttonWidth = Math.min(Math.max(64, labelWidth + 12), width)
    const buttonX = x + 8
    const buttonY = y - 14
    option.hovered = Utils.isMouseover(mx, my, buttonX, buttonY, buttonWidth, 16)
    const buttonColor = option.hovered ? colors.light : colors.primary

    ZRenderLib.drawRoundedRect(drawContext, buttonX - insetSpacing, buttonY - insetSpacing, buttonWidth + doubleInsetSpacing, 16 + doubleInsetSpacing, 4, colors.tertiary)
    ZRenderLib.drawRoundedRect(drawContext, buttonX, buttonY, buttonWidth, 16, 3, buttonColor)
    ZRenderLib.drawGUIString(drawContext, label, buttonX + (buttonWidth - labelWidth) / 2, buttonY + 4, colors.text, 1, false, textShadow, 512)

    const state = hud.state
    const status = !hud.isFeatureOn() ? "§cDisabled" : state.minimized ? "§eMinimized" : `§7Scale ${state.scale.toFixed(2)}x`
    ZRenderLib.drawGUIString(drawContext, status, buttonX + buttonWidth + 8, buttonY + 4, colors.secondaryText, 1, false, textShadow, 512)

    if (mouseOver && Utils.isElementClicked(`${option.varname}-hud`)) {
        config.OpenHudEditor(hud)
    }
}

export const checkboxRowHeight = 17
const getVisibleCheckboxOptions = (option, config) => {
    const visibleOptions = []
    option.options.forEach(opt => {
        const extra = opt[3]
        if (extra?.requires && !config.checkDependencies(extra.requires)) return
        visibleOptions.push(opt)
    })
    return visibleOptions
}
const getCheckboxRows = (option, visibleOptions) => {
    if (!isSearchFiltered(option)) return visibleOptions
    const rows = []
    visibleOptions.forEach(opt => {
        if (isSearchFilteredOut(option, opt[0])) return
        rows.push(opt)
    })
    return rows
}
const _getCheckboxWidth = (option, visibleOptions) => {
    const previewWidth = option.getPreview ? itemPreviewWidth : 0
    return Math.max(80, Utils.getLongest(getOptionNames(visibleOptions)).width + 24 + previewWidth)
}
export const getCheckboxWidth = (option, config) => _getCheckboxWidth(option, getVisibleCheckboxOptions(option, config))

export const drawCheckbox = (drawContext, mx, my, x, y, option, config, mouseOver) => {
    const visibleOptions = getVisibleCheckboxOptions(option, config)
    const rows = getCheckboxRows(option, visibleOptions)
    const hasHiddenRows = rows.length < visibleOptions.length
    const progress = getMenuProgress(option)
    const isOpen = isMenuOpen(option)
    const w = _getCheckboxWidth(option, visibleOptions)
    const contentX = option.getPreview ? x + itemPreviewSize + 2 : x

    ZRenderLib.drawRoundedRect(drawContext, x - insetSpacing, y - insetSpacing, w + doubleInsetSpacing, (isOpen ? 16 + checkboxRowHeight * rows.length : 16) * (progress || 1) + doubleInsetSpacing, 4, Variables.globalColors.tertiary)

    // Draw option outline
    const selectedNames = []
    visibleOptions.forEach(([prettyName, varName]) => {
        if (!option.value.includes(varName)) return
        selectedNames.push(prettyName)
    })
    let selectedLabel = "None"
    if (selectedNames.length == 1) {
        selectedLabel = selectedNames[0]
    } else if (selectedNames.length > 1) {
        selectedLabel = `... (${selectedNames.length})`
    }
    let mainFlatCorners = isOpen ? ZRenderLib.BOTTOM_FLAT_CORNERS : ZRenderLib.FlattenRoundedRectCorner.NONE
    ZRenderLib.drawRoundedRect(drawContext, x, y, w, 16, 4, Variables.globalColors.primary, mainFlatCorners)
    ZRenderLib.drawGUIString(drawContext, selectedLabel, x + 4, y + 4, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
    ZRenderLib.drawGUIString(drawContext, isOpen && !hasHiddenRows ? "▲" : "▼", x + w - 8, y + 4, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)

    option.hovered = Utils.isMouseover(mx, my, x, y, w, 16)
    if (isOpen || progress) {
        rows.forEach(([prettyName, varName], i) => {
            const rowY = y + (16 + i * checkboxRowHeight) * progress
            let mOver = isOpen && Utils.isMouseover(mx, my, x, rowY, w, checkboxRowHeight)
            if (mOver && Utils.isElementClicked(`${option.varname}-option-${i}`)) {
                if (option.value.includes(varName)) {
                    const newValue = []
                    option.value.forEach(selectedVarName => {
                        if (selectedVarName == varName) return
                        newValue.push(selectedVarName)
                    })
                    option.value = newValue
                } else {
                    option.value.push(varName)
                }
                option.time = Date.now()
                option.progress = 1
                option.changed = true
            }
            if (mOver) {
                option.hovered = true
            }

            // Draw option background
            let hoverColor = null
            if (progress > 0.9 && mOver) {
                hoverColor = Variables.globalColors.light
            } else {
                hoverColor = Variables.globalColors.dark
            }

            let itemFlatCorners = (i == rows.length - 1) ? ZRenderLib.TOP_FLAT_CORNERS : ZRenderLib.ALL_FLAT_CORNERS
            ZRenderLib.drawRoundedRect(drawContext, x, rowY, w, checkboxRowHeight, 4, hoverColor, itemFlatCorners)

            // Draw divider line
            ZRenderLib.drawRect(drawContext, x, rowY, w, 1, Variables.globalColors.primary)

            // Draw currently selected square
            if (option.value.includes(varName)) {
                ZRenderLib.drawRoundedRect(drawContext, contentX + 3, rowY + 4, 10, 10, 3, Variables.globalColors.primary)
                ZRenderLib.drawGUIString(drawContext, "§l✓", contentX + 6, rowY + 4, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
            }

            // Draw option text
            if (progress > 0.9) {
                drawSearchHighlight(drawContext, option, prettyName, contentX + 16, rowY + 5)
                ZRenderLib.drawGUIString(drawContext, prettyName, contentX + 16, rowY + 5, Variables.globalColors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)
                drawItemPreview(drawContext, mx, my, x + 2, rowY + 1, option, varName)
            }
        })
    }

    if (mouseOver && Utils.isElementClicked(`${option.varname}-dropdown`)) {
        toggleMenu(option, hasHiddenRows)
    }
}

const gridChipHeight = 12
const gridRowHeight = 16
const gridGap = 4
const gridCompactButtonWidth = 16
const gridEditorPadding = 6
const gridEditorHeaderHeight = 12
const gridItemModes = ["always", "never"]
const gridResetLabel = "Reset"
const gridAddLabel = "Add"
const gridSwitchWidth = 40
const gridSwitchHeight = 10

const getChipWidth = (label) => {
    return Math.ceil(ZRenderLib.getStringWidth(label)) + 8
}
export const getSelectionGridHeaderWidth = () => {
    return getChipWidth(gridResetLabel) + gridSwitchWidth + gridGap * 4
}

const isSelectionGridEnabled = (option, config) => {
    const toggleVarname = option.extra.toggleVarname
    return !toggleVarname || config[toggleVarname] == true
}
const isSelectionGridCompact = (option) => {
    for (let i = 0; i < option.options.length; i++) {
        if (option.options[i].choices.length > 1) return false
    }
    return true
}

const getGridItemsLabel = (rowValue, isCompact) => {
    const itemCount = rowValue.always.length + rowValue.never.length
    if (isCompact) return itemCount > 0 ? `${itemCount}` : "+"
    return itemCount > 0 ? `Items (${itemCount})` : "Items"
}
const removeGridItem = (rowValue, item) => {
    const itemLists = [rowValue.always, rowValue.never]
    itemLists.forEach(itemList => {
        const index = itemList.indexOf(item)
        if (index != -1) {
            itemList.splice(index, 1)
        }
    })
}
const getGridInput = (option, mode) => {
    return Utils.getInput(option, mode)
}
const clearGridInput = (input) => {
    input.setText("")
}
const tryAddGridItem = (option, mode) => {
    const input = getGridInput(option, mode)
    let item = input.text.trim()
    if (item == "" || option.openRowKey == null) return
    if (option.extra.formatItem) {
        item = option.extra.formatItem(item)
    }
    clearGridInput(input)

    const rowValue = option.value[option.openRowKey]
    if (rowValue[mode].includes(item)) return
    option.old = JSON.parse(JSON.stringify(option.value))
    removeGridItem(rowValue, item)
    rowValue[mode].push(item)
    option.changed = true
}
const setupGridInputs = (option) => {
    gridItemModes.forEach(mode => {
        if (getGridInput(option, mode)) return
        const input = new Utils.TextInput(option.extra.inputPlaceholder, true, false, false)
        input.onGuiKey((text) => {
            input.text = option.extra.uppercase ? text.toUpperCase() : text
        })
        input.onEnter((text) => {
            tryAddGridItem(option, mode)
        })
        Utils.setInput(option, input, mode)
    })
}
const toggleGridEditor = (option, rowKey) => {
    gridItemModes.forEach(mode => {
        const input = getGridInput(option, mode)
        input.callOnExit()
        clearGridInput(input)
    })
    option.openRowKey = option.openRowKey == rowKey ? null : rowKey
}

const getGridEditorLayout = (option, row, y, width) => {
    const rowValue = option.value[row.key]
    const rightX = width - gridEditorPadding
    const sections = []
    let sectionY = y + gridEditorPadding
    gridItemModes.forEach(mode => {
        const inputY = sectionY + gridEditorHeaderHeight
        const items = []
        let itemX = gridEditorPadding
        let itemY = inputY + gridRowHeight + 1
        rowValue[mode].forEach(item => {
            const itemWidth = Math.min(rightX - gridEditorPadding, getChipWidth(item) + 10)
            if (itemX > gridEditorPadding && itemX + itemWidth > rightX) {
                itemX = gridEditorPadding
                itemY += gridRowHeight
            }
            items.push({ item: item, x: itemX, y: itemY, width: itemWidth })
            itemX += itemWidth + gridGap
        })
        sections.push({
            mode: mode,
            headerY: sectionY,
            inputY: inputY,
            items: items,
        })
        sectionY = (items.length > 0 ? itemY : inputY) + gridRowHeight + 3
    })
    return {
        row: row,
        y: y,
        height: sectionY - 7 + gridEditorPadding - y,
        sections: sections,
    }
}

export const getSelectionGridLayout = (option, width, config) => {
    const layout = {
        width: width,
        height: 0,
        rows: [],
        editor: null,
        isCompact: isSelectionGridCompact(option),
        isEnabled: isSelectionGridEnabled(option, config),
    }
    if (!layout.isEnabled) return layout

    const previewWidth = option.getPreview ? itemPreviewWidth : 0
    let nameWidth = 0
    option.options.forEach(row => {
        nameWidth = Math.max(nameWidth, Math.ceil(ZRenderLib.getStringWidth(row.name)))
    })

    let y = 0
    const finishLine = (lineRows) => {
        y += gridRowHeight
        lineRows.forEach(row => {
            if (row.key != option.openRowKey) return
            layout.editor = getGridEditorLayout(option, row, y, width)
            y += layout.editor.height + gridGap
        })
    }

    if (layout.isCompact) {
        const chipWidth = nameWidth + 8
        const columnWidth = previewWidth + chipWidth + gridGap + gridCompactButtonWidth + gridGap * 3
        const columnCount = Math.max(1, Math.floor((width + gridGap * 3) / columnWidth))
        let lineRows = []
        option.options.forEach((row, index) => {
            const previewX = lineRows.length * columnWidth
            const x = previewX + previewWidth
            layout.rows.push({
                row: row,
                previewX: previewX,
                y: y,
                chips: [
                    { choice: row.choices[0], label: row.name, x: x, y: y, width: chipWidth },
                ],
                buttonX: x + chipWidth + gridGap,
                buttonWidth: gridCompactButtonWidth,
            })
            lineRows.push(row)
            if (lineRows.length == columnCount || index == option.options.length - 1) {
                finishLine(lineRows)
                lineRows = []
            }
        })
    } else {
        const buttonWidth = getChipWidth("Items (00)")
        const chipStartX = previewWidth + nameWidth + 8
        const chipEndX = width - buttonWidth - gridGap * 2
        option.options.forEach(row => {
            const rowY = y
            const chips = []
            let chipX = chipStartX
            row.choices.forEach(choice => {
                const chipWidth = getChipWidth(choice.name)
                if (chipX > chipStartX && chipX + chipWidth > chipEndX) {
                    chipX = chipStartX
                    y += gridRowHeight
                }
                chips.push({ choice: choice, label: choice.name, x: chipX, y: y, width: chipWidth })
                chipX += chipWidth + gridGap
            })
            layout.rows.push({
                row: row,
                previewX: 0,
                y: rowY,
                chips: chips,
                buttonX: width - buttonWidth,
                buttonWidth: buttonWidth,
            })
            finishLine([row])
        })
    }
    layout.height = y
    return layout
}

export const drawSelectionGrid = (drawContext, mx, my, x, headerY, y, option, layout, config, drawTooltip) => {
    const colors = Variables.globalColors
    const textShadow = Variables.globalConfig.globalTextShadow
    x = Math.round(x)
    y = Math.round(y)
    headerY = Math.round(headerY)

    setupGridInputs(option)

    const drawChip = (chipX, chipY, width, label, isLit, isEnabled, clickID, tooltipText) => {
        const isHovered = Utils.isMouseover(mx, my, chipX, chipY, width, gridChipHeight)
        if (isHovered && tooltipText) {
            const tooltipWidth = Math.ceil(ZRenderLib.getStringWidth(tooltipText)) + 10
            drawTooltip({
                line: tooltipText,
                x: Math.min(chipX, x + layout.width - tooltipWidth),
                y: chipY - 10,
            })
        }

        let chipColor = isLit ? colors.primary : colors.dark
        let textColor = isLit ? colors.text : colors.secondaryText
        if (!isEnabled) {
            chipColor = colors.secondary
            textColor = colors.bright
        } else if (isHovered) {
            chipColor = colors.light
            textColor = colors.text
        }
        const outlineColor = isLit && !isEnabled ? colors.primary : colors.tertiary
        ZRenderLib.drawRoundedRect(drawContext, chipX - insetSpacing, chipY - insetSpacing, width + doubleInsetSpacing, gridChipHeight + doubleInsetSpacing, 4, outlineColor)
        ZRenderLib.drawRoundedRect(drawContext, chipX, chipY, width, gridChipHeight, 3, chipColor)
        const textX = chipX + Math.floor((width - ZRenderLib.getStringWidth(label)) / 2)
        drawSearchHighlight(drawContext, option, label, textX, chipY + 2)
        ZRenderLib.drawGUIString(drawContext, label, textX, chipY + 2, textColor, 1, false, textShadow, 512)
        return isEnabled && isHovered && Utils.isElementClicked(`${option.varname}-${clickID}`)
    }

    const headerRightX = x + layout.width
    let resetRightX = headerRightX
    if (option.extra.toggleVarname) {
        const toggleOption = config.data.allOptions[option.extra.toggleVarname]
        const switchX = headerRightX - gridSwitchWidth
        const switchY = headerY + 1
        if (!toggleOption.time) {
            toggleOption.time = Date.now()
            toggleOption.progress = gridSwitchWidth - 12
        }
        _drawSwitch(drawContext, switchX, switchY, gridSwitchWidth, gridSwitchHeight, toggleOption.value, toggleOption.progress, toggleOption.time)
        if (Utils.isMouseover(mx, my, switchX, switchY - 1, gridSwitchWidth, gridSwitchHeight + 2) && Utils.isElementClicked(`${option.varname}-toggle`)) {
            config.SetOptionValue(option.extra.toggleVarname, !toggleOption.value)
        }
        resetRightX = switchX - gridGap * 2
    }
    if (!layout.isEnabled) {
        gridItemModes.forEach(mode => {
            getGridInput(option, mode).callOnExit()
        })
        return
    }
    const resetWidth = getChipWidth(gridResetLabel)
    if (option.canReset && drawChip(resetRightX - resetWidth, headerY, resetWidth, gridResetLabel, false, true, "reset", null)) {
        config.ResetOption(option)
    }

    layout.rows.forEach(rowLayout => {
        const row = rowLayout.row
        const rowValue = option.value[row.key]
        const rowY = y + rowLayout.y
        drawItemPreview(drawContext, mx, my, x + rowLayout.previewX, rowY - 2, option, row.key)
        if (!layout.isCompact) {
            const nameX = option.getPreview ? x + itemPreviewWidth : x
            drawSearchHighlight(drawContext, option, row.name, nameX, rowY + 2)
            ZRenderLib.drawGUIString(drawContext, row.name, nameX, rowY + 2, colors.text, 1, false, textShadow, 512)
        }

        rowLayout.chips.forEach(chip => {
            const choice = chip.choice
            const isSelected = rowValue.selected.includes(choice.key)
            const isAvailable = config.checkDependencies(choice.requires)
            const tooltipText = isAvailable ? null : choice.requiresText
            if (!drawChip(x + chip.x, y + chip.y, chip.width, chip.label, isSelected, isAvailable, `${row.key}-${choice.key}`, tooltipText)) return
            if (isSelected) {
                rowValue.selected.splice(rowValue.selected.indexOf(choice.key), 1)
            } else {
                rowValue.selected.push(choice.key)
            }
            option.changed = true
        })

        const isOpen = option.openRowKey == row.key
        const itemsTooltip = isOpen ? null : option.extra.itemsTooltip
        if (drawChip(x + rowLayout.buttonX, rowY, rowLayout.buttonWidth, getGridItemsLabel(rowValue, layout.isCompact), isOpen, true, `${row.key}-items`, itemsTooltip)) {
            toggleGridEditor(option, row.key)
        }
    })

    const editor = layout.editor
    if (!editor) return

    const rowKey = editor.row.key
    const editorX = x + gridEditorPadding
    const addWidth = getChipWidth(gridAddLabel)
    const addX = x + layout.width - gridEditorPadding - addWidth
    const inputWidth = addX - gridGap - 1 - editorX
    Utils.drawRoundOutline(drawContext, x, y + editor.y, layout.width, editor.height, colors.primary, colors.secondary, 4)

    editor.sections.forEach(section => {
        const mode = section.mode
        const input = getGridInput(option, mode)
        const inputY = y + section.inputY
        const headerText = mode == "always" ? `§a${option.extra.alwaysLabel}` : `§c${option.extra.neverLabel}`
        ZRenderLib.drawGUIString(drawContext, headerText, editorX, y + section.headerY, colors.text, 1, false, textShadow, 512)

        if (drawChip(addX, inputY, addWidth, gridAddLabel, true, true, `${rowKey}-${mode}-add`, null)) {
            tryAddGridItem(option, mode)
        }

        const isInputHovered = Utils.isMouseover(mx, my, editorX, inputY, inputWidth, gridChipHeight)
        if (input.isActive) {
            if (Utils.isLeftMouseButtonClicked(true) && !isInputHovered) {
                input.callOnExit()
            }
        } else if (isInputHovered && Utils.isElementClicked(`${option.varname}-${mode}-input`)) {
            input.isActive = true
        }
        ZRenderLib.drawRoundedRect(drawContext, editorX - insetSpacing, inputY - insetSpacing, inputWidth + doubleInsetSpacing, gridChipHeight + doubleInsetSpacing, 4, colors.primary)
        ZRenderLib.drawRoundedRect(drawContext, editorX, inputY, inputWidth, gridChipHeight, 3, colors.dark)
        input.draw(drawContext, editorX + 2, inputY, inputWidth - 2, 10)

        section.items.forEach(itemLayout => {
            const item = itemLayout.item
            const itemX = x + itemLayout.x
            const itemY = y + itemLayout.y
            const removeX = itemX + itemLayout.width - 12
            const isRemoveHovered = Utils.isMouseover(mx, my, removeX, itemY, 12, gridChipHeight)

            ZRenderLib.drawRoundedRect(drawContext, itemX - insetSpacing, itemY - insetSpacing, itemLayout.width + doubleInsetSpacing, gridChipHeight + doubleInsetSpacing, 4, colors.tertiary)
            ZRenderLib.drawRoundedRect(drawContext, itemX, itemY, itemLayout.width, gridChipHeight, 3, colors.dark)
            ZRenderLib.drawGUIString(drawContext, item, itemX + 4, itemY + 2, colors.text, 1, false, textShadow, 512)
            ZRenderLib.drawGUIString(drawContext, "⤬", removeX + 2, itemY + 2, isRemoveHovered ? ZRenderLib.YELLOW : colors.text, 1, false, textShadow, 512)

            if (isRemoveHovered && Utils.isElementClicked(`${option.varname}-${rowKey}-${mode}-remove-${item}`)) {
                removeGridItem(option.value[rowKey], item)
                option.changed = true
            }
        })
    })
}
