import * as ZRenderLib from "../ZRenderLib/index"
import { PlaySound } from "ZCore"
import * as Hud from "./hud"
import * as Snap from "./hudSnap"

const SNAP_THRESHOLD = 4
const HANDLE_SIZE = 5
const UNDO_LIMIT = 100
const MERGE_WINDOW_MS = 600
const BAR_HEIGHT = 16
const SLIDER_WIDTH = 90
const SCREEN_MARGIN = 4
const MENU_ROW_HEIGHT = 12
const PANEL_BOTTOM_OFFSET = SCREEN_MARGIN
const LABEL_HEIGHT = 10
const SCREEN_GUIDE_COLOR = [255, 255, 255, 150]
const LANDMARK_COLOR = [255, 255, 255, 40]
const KEY = {
    ESCAPE: ZKeys.getKeyCode("KEY_ESCAPE"),
    TAB: ZKeys.getKeyCode("KEY_TAB"),
    DELETE: ZKeys.getKeyCode("KEY_DELETE"),
    RIGHT: ZKeys.getKeyCode("KEY_RIGHT"),
    LEFT: ZKeys.getKeyCode("KEY_LEFT"),
    DOWN: ZKeys.getKeyCode("KEY_DOWN"),
    UP: ZKeys.getKeyCode("KEY_UP"),
    M: ZKeys.getKeyCode("KEY_M"),
    R: ZKeys.getKeyCode("KEY_R"),
    Y: ZKeys.getKeyCode("KEY_Y"),
    Z: ZKeys.getKeyCode("KEY_Z"),
}
const HINT = "Scale: Scroll | Nudge: Arrows | No Snapping: Hold Ctrl"
const SCALE_INPUT_KEYS = {
    BACKSPACE: ZKeys.getKeyCode("KEY_BACKSPACE"),
    ENTER: ZKeys.getKeyCode("KEY_ENTER"),
    NUMPAD_ENTER: ZKeys.getKeyCode("KEY_NUMPADENTER"),
    PERIOD: ZKeys.getKeyCode("KEY_PERIOD"),
    NUMPAD_DECIMAL: ZKeys.getKeyCode("KEY_DECIMAL"),
}
const SCALE_INPUT_DIGITS = {}
for (let i = 0; i <= 9; i++) {
    SCALE_INPUT_DIGITS[ZKeys.getKeyCode(`KEY_${i}`)] = `${i}`
    SCALE_INPUT_DIGITS[ZKeys.getKeyCode(`KEY_NUMPAD${i}`)] = `${i}`
}
const SCALE_INPUT_MAX_LENGTH = 5

const gui = new Gui()
const editor = {
    returnTo: null,
    selected: null,
    hovered: null,
    drag: null,
    guides: [],
    entries: [],
    controls: [],
    panels: [],
    pressedControlID: null,
    undo: [],
    redo: [],
    lastEdit: null,
    touched: new Set(),
    screenWidth: 0,
    screenHeight: 0,
    guiScale: 1,
    menuOpen: false,
    scaleInput: null,
}

Hud.setEditorOpenCheck(() => gui.isOpen())


const findEntry = (hud) => {
    for (let i = 0; i < editor.entries.length; i++) {
        if (editor.entries[i].hud == hud) return editor.entries[i]
    }
    return null
}

const touch = (hud) => {
    editor.touched.add(hud.config)
}

const saveTouched = () => {
    editor.touched.forEach(config => config.data.save())
    editor.touched.clear()
}

const commit = (changes) => {
    if (changes.length == 0) return
    editor.undo.push(changes)
    if (editor.undo.length > UNDO_LIMIT) {
        editor.undo.shift()
    }
    editor.redo = []
    editor.lastEdit = null
    changes.forEach(change => touch(change.hud))
}

const commitMerged = (hud, kind, before) => {
    if (Hud.statesEqual(before, hud.state)) return
    const now = Date.now()
    const last = editor.lastEdit
    if (last && last.hud == hud && last.kind == kind && now - last.time < MERGE_WINDOW_MS && editor.undo[editor.undo.length - 1] == last.changes) {
        last.changes[0].after = Hud.copyState(hud.state)
        last.time = now
        touch(hud)
        return
    }
    const changes = [{ hud, before, after: Hud.copyState(hud.state) }]
    commit(changes)
    editor.lastEdit = { hud, kind, time: now, changes }
}

const applyHistory = (from, to, key) => {
    const changes = from.pop()
    if (!changes) return
    changes.forEach(change => {
        change.hud.state = change[key]
        touch(change.hud)
    })
    to.push(changes)
    editor.lastEdit = null
}

const undo = () => applyHistory(editor.undo, editor.redo, "before")
const redo = () => applyHistory(editor.redo, editor.undo, "after")

const editState = (hud, mutate) => {
    const before = Hud.copyState(hud.state)
    mutate(hud.state)
    if (!Hud.statesEqual(before, hud.state)) {
        commit([{ hud, before, after: Hud.copyState(hud.state) }])
    }
}

const resetPosition = (hud) => editState(hud, state => {
    const defaults = hud.defaults
    state.anchorX = defaults.anchorX
    state.anchorY = defaults.anchorY
    state.x = defaults.x
    state.y = defaults.y
    state.attach = null
})

const resetScale = (hud) => editState(hud, state => { state.scale = hud.defaults.scale })

const startScaleInput = (hud) => {
    editor.scaleInput = { hud, text: hud.state.scale.toFixed(2) }
}

const commitScaleInput = () => {
    const input = editor.scaleInput
    if (!input) return
    editor.scaleInput = null
    const value = parseFloat(input.text)
    if (!(value > 0)) return
    editState(input.hud, state => { state.scale = Hud.clampScale(value) })
}

const typeScaleInput = (keyCode) => {
    const input = editor.scaleInput
    if (keyCode == SCALE_INPUT_KEYS.ENTER || keyCode == SCALE_INPUT_KEYS.NUMPAD_ENTER) {
        commitScaleInput()
        return
    }
    if (keyCode == KEY.ESCAPE) {
        editor.scaleInput = null
        return
    }
    if (keyCode == SCALE_INPUT_KEYS.BACKSPACE) {
        input.text = input.text.slice(0, -1)
        return
    }
    let character = SCALE_INPUT_DIGITS[keyCode]
    if ((keyCode == SCALE_INPUT_KEYS.PERIOD || keyCode == SCALE_INPUT_KEYS.NUMPAD_DECIMAL) && !input.text.includes(".")) {
        character = "."
    }
    if (character && input.text.length < SCALE_INPUT_MAX_LENGTH) {
        input.text += character
    }
}

const resetHuds = (huds) => {
    const changes = []
    huds.forEach(hud => {
        const before = Hud.copyState(hud.state)
        hud.state = hud.defaults
        if (!Hud.statesEqual(before, hud.state)) {
            changes.push({ hud, before, after: Hud.copyState(hud.state) })
        }
    })
    commit(changes)
}

const click = () => PlaySound("minecraft:ui.button.click", 1, 1)

const getScoreboardRect = (screenWidth, screenHeight) => {
    if (!Scoreboard.getSidebar()) return null
    const lines = Scoreboard.getLines(true)
    const count = Math.min(15, lines.size())
    if (count == 0) return null
    const separatorWidth = Hud.textWidth(": ")
    let maxWidth = ZRenderLib.getStringWidth(Scoreboard.getTitle().getFormattedText())
    for (let i = 0; i < count; i++) {
        let score = lines.get(i)
        let nameWidth = ZRenderLib.getStringWidth(score.getName().getFormattedText())
        let scoreWidth = ZRenderLib.getStringWidth(score.getFormattedScore())
        maxWidth = Math.max(maxWidth, nameWidth + (scoreWidth > 0 ? separatorWidth + scoreWidth : 0))
    }
    const bodyHeight = count * 9
    const bottom = Math.floor(screenHeight / 2) + Math.floor(bodyHeight / 3)
    const left = screenWidth - maxWidth - 4
    const top = bottom - bodyHeight - 10
    return { x: left, y: top, width: screenWidth - 1 - left, height: bottom - top }
}

const getLandmarks = () => {
    const landmarks = []
    const width = editor.screenWidth
    const height = editor.screenHeight
    try {
        const scoreboard = getScoreboardRect(width, height)
        if (scoreboard) {
            landmarks.push(scoreboard)
        }
    } catch (e) { }
    landmarks.push({ x: Math.floor(width / 2) - 91, y: height - 22, width: 182, height: 22 })
    return landmarks
}

const buildTargets = (excludedHud) => {
    const rects = []
    editor.entries.forEach(entry => {
        if (entry.hud == excludedHud || entry.hud.isAttachedTo(excludedHud)) return
        rects.push(entry.rect)
    })
    return Snap.buildTargets(editor.screenWidth, editor.screenHeight, rects, getLandmarks())
}

const relayout = () => {
    Hud.layoutHuds(editor.entries, editor.screenWidth, editor.screenHeight, editor.guiScale)
    editor.entries.forEach(entry => { entry.rect = entry.hud.rect })
}

const detachInPlace = (hud) => {
    const rect = hud.rect
    hud.state.attach = null
    hud.place(rect.x, rect.y, rect.width, rect.height, editor.screenWidth, editor.screenHeight, editor.guiScale, true)
}

const detach = (hud) => {
    const before = Hud.copyState(hud.state)
    detachInPlace(hud)
    if (!Hud.statesEqual(before, hud.state)) {
        commit([{ hud, before, after: Hud.copyState(hud.state) }])
    }
}

const nearestAlignment = (start, size, targetStart, targetSize) => {
    const distances = [
        Math.abs(start - targetStart),
        Math.abs(start + size / 2 - (targetStart + targetSize / 2)),
        Math.abs(start + size - (targetStart + targetSize)),
    ]
    let best = 0
    for (let i = 1; i < distances.length; i++) {
        if (distances[i] < distances[best]) {
            best = i
        }
    }
    return best / 2
}

const overlapLength = (start, size, targetStart, targetSize) => Math.min(start + size, targetStart + targetSize) - Math.max(start, targetStart)

const dockBetween = (rect, target, tolerance) => {
    const candidates = []
    if (overlapLength(rect.x, rect.width, target.x, target.width) > 0) {
        const align = nearestAlignment(rect.x, rect.width, target.x, target.width)
        candidates.push({ gap: rect.y - (target.y + target.height), parentX: align, parentY: 1, selfX: align, selfY: 0 })
        candidates.push({ gap: target.y - (rect.y + rect.height), parentX: align, parentY: 0, selfX: align, selfY: 1 })
    }
    if (overlapLength(rect.y, rect.height, target.y, target.height) > 0) {
        const align = nearestAlignment(rect.y, rect.height, target.y, target.height)
        candidates.push({ gap: rect.x - (target.x + target.width), parentX: 1, parentY: align, selfX: 0, selfY: align })
        candidates.push({ gap: target.x - (rect.x + rect.width), parentX: 0, parentY: align, selfX: 1, selfY: align })
    }
    let best = null
    candidates.forEach(candidate => {
        if (candidate.gap < -tolerance || candidate.gap > Snap.GAP + tolerance) return
        if (!best || Math.abs(candidate.gap) < Math.abs(best.gap)) {
            best = candidate
        }
    })
    return best
}

const placeFlush = (hud, dock) => {
    const rect = hud.rect
    const parentRect = dock.hud.rect
    let x = rect.x
    let y = rect.y
    if (dock.parentY != dock.selfY) {
        y = dock.parentY == 1 ? parentRect.y + parentRect.height : parentRect.y - rect.height
    } else {
        x = dock.parentX == 1 ? parentRect.x + parentRect.width : parentRect.x - rect.width
    }
    hud.place(x, y, rect.width, rect.height, editor.screenWidth, editor.screenHeight, editor.guiScale, true)
}

const findDock = (hud, rect) => {
    const tolerance = 1 / editor.guiScale + 0.01
    let best = null
    for (let i = 0; i < editor.entries.length; i++) {
        let target = editor.entries[i].hud
        if (target == hud || target.isAttachedTo(hud)) continue
        let dock = dockBetween(rect, target.rect, tolerance)
        if (dock && (!best || Math.abs(dock.gap) < Math.abs(best.gap))) {
            dock.hud = target
            best = dock
        }
    }
    return best
}

const buildEntries = () => {
    const entries = []
    const huds = Hud.getHuds()
    for (let i = 0; i < huds.length; i++) {
        let hud = huds[i]
        if (!hud.isEnabled()) continue
        let content = hud.getContent(true)
        if (!content) continue
        entries.push({ hud, content, rect: hud.rect })
    }
    editor.entries = entries
    relayout()
    if (editor.selected && !findEntry(editor.selected)) {
        editor.selected = null
    }
}

const startMove = (entry, mouseX, mouseY) => {
    const before = Hud.copyState(entry.hud.state)
    detachInPlace(entry.hud)
    editor.drag = {
        type: "move",
        hud: entry.hud,
        before,
        dock: null,
        grabX: mouseX - entry.rect.x,
        grabY: mouseY - entry.rect.y,
        targets: buildTargets(entry.hud),
    }
}

const startScale = (entry) => {
    editor.drag = {
        type: "scale",
        hud: entry.hud,
        before: Hud.copyState(entry.hud.state),
        left: entry.rect.x,
        top: entry.rect.y,
        baseWidth: entry.content.width,
        baseHeight: entry.content.height,
        targets: buildTargets(entry.hud),
    }
}

const sliderValue = (fraction) => Hud.MIN_SCALE * Math.pow(Hud.MAX_SCALE / Hud.MIN_SCALE, Math.min(1, Math.max(0, fraction)))
const sliderFraction = (scale) => Math.log(scale / Hud.MIN_SCALE) / Math.log(Hud.MAX_SCALE / Hud.MIN_SCALE)

const startSlider = (hud, sliderX) => {
    editor.drag = {
        type: "slider",
        hud,
        before: Hud.copyState(hud.state),
        sliderX,
    }
}

const updateDrag = (mouseX, mouseY) => {
    const drag = editor.drag
    if (!drag) return
    const entry = findEntry(drag.hud)
    if (!entry) {
        editor.drag = null
        return
    }
    const hud = drag.hud
    const snapping = !ZKeys.isCtrlDown()
    const screenWidth = editor.screenWidth
    const screenHeight = editor.screenHeight
    const guiScale = editor.guiScale
    editor.guides = []

    if (drag.type == "move") {
        const width = entry.rect.width
        const height = entry.rect.height
        let x = mouseX - drag.grabX
        let y = mouseY - drag.grabY
        if (snapping) {
            const offset = Snap.snapRect({ x, y, width, height }, drag.targets, SNAP_THRESHOLD)
            x += offset.dx
            y += offset.dy
        }
        hud.place(x, y, width, height, screenWidth, screenHeight, guiScale, true)
    } else if (drag.type == "scale") {
        const baseWidth = drag.baseWidth
        const baseHeight = drag.baseHeight
        let scale = Math.max((mouseX - drag.left) / baseWidth, (mouseY - drag.top) / baseHeight)
        let precision = 100
        if (snapping) {
            const dx = Snap.snapEnd(drag.left, baseWidth * scale, drag.targets.xs, SNAP_THRESHOLD)
            const dy = Snap.snapEnd(drag.top, baseHeight * scale, drag.targets.ys, SNAP_THRESHOLD)
            const useX = dx != 0 && (dy == 0 || Math.abs(dx) <= Math.abs(dy))
            if (useX) {
                scale = (baseWidth * scale + dx) / baseWidth
                precision = 1000
            } else if (dy != 0) {
                scale = (baseHeight * scale + dy) / baseHeight
                precision = 1000
            }
        }
        hud.state.scale = Hud.clampScale(scale, precision)
        if (hud.getSlot() == hud) {
            hud.place(drag.left, drag.top, baseWidth * hud.state.scale, baseHeight * hud.state.scale, screenWidth, screenHeight, guiScale, true)
        }
    } else if (drag.type == "slider") {
        hud.state.scale = Hud.clampScale(sliderValue((mouseX - drag.sliderX) / SLIDER_WIDTH))
    }

    relayout()
    if (drag.type == "move") {
        drag.dock = findDock(hud, entry.rect)
        if (drag.dock) {
            placeFlush(hud, drag.dock)
            relayout()
        }
    }
    if (snapping && drag.type != "slider") {
        editor.guides = Snap.findGuides(entry.rect, drag.targets, 0.5 / guiScale + 0.01)
    }
}

const finishDrag = (keep) => {
    const drag = editor.drag
    if (!drag) return
    editor.drag = null
    editor.guides = []
    if (!keep) {
        drag.hud.state = drag.before
        return
    }
    const dock = drag.dock
    if (dock) {
        const rect = drag.hud.rect
        drag.hud.state.attach = { to: dock.hud.id, parentX: dock.parentX, parentY: dock.parentY, selfX: dock.selfX, selfY: dock.selfY, x: 0, y: 0 }
        drag.hud.place(rect.x, rect.y, rect.width, rect.height, editor.screenWidth, editor.screenHeight, editor.guiScale, false)
    }
    if (!Hud.statesEqual(drag.before, drag.hud.state)) {
        commit([{ hud: drag.hud, before: drag.before, after: Hud.copyState(drag.hud.state) }])
    }
}

const nudge = (hud, dx, dy) => {
    const entry = findEntry(hud)
    if (!entry) return
    const step = ZKeys.isShiftDown() ? 10 : ZKeys.isAltDown() ? 5 : ZKeys.isCtrlDown() ? 1 / editor.guiScale : 1
    const slot = hud.getSlot()
    const before = Hud.copyState(slot.state)
    const rect = entry.rect
    slot.place(rect.x + dx * step, rect.y + dy * step, rect.width, rect.height, editor.screenWidth, editor.screenHeight, editor.guiScale, false)
    relayout()
    commitMerged(slot, "nudge", before)
}

const scaleBy = (hud, direction) => {
    if (direction == 0) return
    const before = Hud.copyState(hud.state)
    if (ZKeys.isShiftDown()) {
        hud.state.scale = hud.defaults.scale
    } else {
        const step = ZKeys.isCtrlDown() ? 0.01 : ZKeys.isAltDown() ? 0.25 : 0.05
        hud.state.scale = Hud.clampScale(hud.state.scale + Math.sign(direction) * step)
    }
    commitMerged(hud, "scale", before)
}

const toggleMinimized = (hud) => editState(hud, state => { state.minimized = !state.minimized })
const disableDisplay = (hud) => {
    if (!hud.canToggleFeature()) return
    if (editor.selected == hud) {
        editor.selected = null
    }
    hud.setFeatureOn(false)
}

const cycleSelection = (backwards) => {
    const entries = editor.entries
    if (entries.length == 0) return
    const index = entries.indexOf(findEntry(editor.selected))
    const next = index == -1 ? 0 : (index + (backwards ? entries.length - 1 : 1)) % entries.length
    editor.selected = entries[next].hud
}

const closeEditor = () => {
    commitScaleInput()
    finishDrag(true)
    saveTouched()
    const returnTo = editor.returnTo
    editor.returnTo = null
    if (returnTo) {
        returnTo()
    } else {
        gui.close()
    }
}

const addControl = (x, y, width, height, onPress, clickID = null) => {
    const control = { x, y, width, height, onPress, clickID }
    editor.controls.push(control)
    return control
}

const drawButton = (drawContext, x, y, label, mouseX, mouseY, onPress, active = false) => {
    const colors = Hud.getColors()
    const width = Hud.textWidth(label) + 8
    const control = addControl(x, y, width, BAR_HEIGHT - 4, onPress, `button-${label}`)
    const hovered = Hud.contains(control, mouseX, mouseY)
    ZRenderLib.drawRoundedRect(drawContext, x, y, width, BAR_HEIGHT - 4, 3, hovered ? colors.light : active ? colors.primary : colors.dark)
    ZRenderLib.drawGUIString(drawContext, label, x + 4, y + 2, hovered ? ZRenderLib.YELLOW : colors.text, 1, false, Hud.textShadow(), 512)
    return width
}

const buttonsWidth = (buttons) => {
    let width = 0
    buttons.forEach(([label]) => {
        width += Hud.textWidth(label) + 8 + 4
    })
    return width
}

const drawPanelFrame = (drawContext, x, y, width, height, onPress) => {
    const colors = Hud.getColors()
    editor.panels.push(addControl(x, y, width, height, onPress))
    ZRenderLib.drawRoundedRect(drawContext, x - 1, y - 1, width + 2, height + 2, 5, colors.primary)
    ZRenderLib.drawRoundedRect(drawContext, x, y, width, height, 4, colors.secondary)
}

const drawButtonRow = (drawContext, buttons, x, y, mouseX, mouseY) => {
    buttons.forEach(([label, action, active]) => {
        x += drawButton(drawContext, x, y, label, mouseX, mouseY, () => {
            click()
            action()
        }, active) + 4
    })
}

const createGlobalPanel = (mouseX, mouseY) => {
    const title = "HUD Editor"
    const titleWidth = Hud.textWidth(title)
    const buttons = []
    let disabledCount = 0
    menuHuds().forEach(hud => {
        if (!hud.isFeatureOn()) {
            disabledCount++
        }
    })
    buttons.push([disabledCount > 0 ? `Displays (${disabledCount} off)` : "Displays", () => {
        editor.menuOpen = !editor.menuOpen
    }, editor.menuOpen])
    buttons.push(["Reset All", () => {
        const huds = []
        editor.entries.forEach(entry => {
            huds.push(entry.hud)
        })
        resetHuds(huds)
    }])
    buttons.push(["Done", closeEditor, true])
    const width = 8 + titleWidth + 8 + buttonsWidth(buttons)
    return {
        width,
        height: BAR_HEIGHT,
        global: true,
        draw: (drawContext, x, y) => {
            const colors = Hud.getColors()
            drawPanelFrame(drawContext, x, y, width, BAR_HEIGHT, () => {
                editor.menuOpen = false
            })
            ZRenderLib.drawGUIString(drawContext, title, x + 8, y + 4, colors.text, 1, false, Hud.textShadow(), 512)
            drawButtonRow(drawContext, buttons, x + 8 + titleWidth + 8, y + 2, mouseX, mouseY)
        },
    }
}

const createToolbarPanel = (entry, mouseX, mouseY) => {
    const hud = entry.hud
    const state = hud.state
    const fullTitle = hud.getTitle()
    let title = fullTitle
    if (Hud.textWidth(fullTitle) > 100) {
        while (title.length > 1 && ZRenderLib.getStringWidth(title + "…") > 100) {
            title = title.slice(0, -1)
        }
        title += "…"
    }
    const buttons = [
        [state.minimized ? "Expand" : "Minimize", () => toggleMinimized(hud)],
    ]
    if (hud.canToggleFeature()) {
        buttons.push(["Disable", () => disableDisplay(hud)])
    }
    if (hud.getParent()) {
        buttons.push(["Detach", () => detach(hud)])
    }
    buttons.push(["Reset Position", () => resetPosition(hud)])
    buttons.push(["Reset Scale", () => resetScale(hud)])
    const titleWidth = Hud.textWidth(title)
    const scaleWidth = Hud.textWidth("00.00x") + 8
    const width = 8 + titleWidth + 10 + SLIDER_WIDTH + 6 + scaleWidth + 6 + buttonsWidth(buttons)
    return {
        width,
        height: BAR_HEIGHT,
        draw: (drawContext, x, y) => {
            const colors = Hud.getColors()
            drawPanelFrame(drawContext, x, y, width, BAR_HEIGHT, () => {
                editor.menuOpen = false
            })
            ZRenderLib.drawGUIString(drawContext, title, x + 8, y + 4, colors.text, 1, false, Hud.textShadow(), 512)

            const sliderX = x + 8 + titleWidth + 10
            const trackY = y + BAR_HEIGHT / 2 - 1
            const knobX = sliderX + sliderFraction(state.scale) * SLIDER_WIDTH
            const defaultX = sliderX + sliderFraction(hud.defaults.scale) * SLIDER_WIDTH
            const sliderControl = addControl(sliderX - 3, y + 2, SLIDER_WIDTH + 6, BAR_HEIGHT - 4, (mx) => {
                startSlider(hud, sliderX)
                hud.state.scale = Hud.clampScale(sliderValue((mx - sliderX) / SLIDER_WIDTH))
            })
            const sliderActive = Hud.contains(sliderControl, mouseX, mouseY) || (editor.drag != null && editor.drag.type == "slider")
            ZRenderLib.drawRoundedRect(drawContext, sliderX, trackY, SLIDER_WIDTH, 3, 1.5, colors.dark)
            ZRenderLib.drawRoundedRect(drawContext, sliderX, trackY, knobX - sliderX, 3, 1.5, colors.primary)
            ZRenderLib.drawRect(drawContext, defaultX, trackY - 2, 1, 7, colors.secondaryText)
            ZRenderLib.drawRoundedRect(drawContext, knobX - 2.5, y + 3, 5, BAR_HEIGHT - 6, 2, sliderActive ? ZRenderLib.YELLOW : colors.text)
            const boxX = sliderX + SLIDER_WIDTH + 6
            const editing = editor.scaleInput != null && editor.scaleInput.hud == hud
            const box = addControl(boxX, y + 2, scaleWidth, BAR_HEIGHT - 4, () => {
                if (!editing) {
                    startScaleInput(hud)
                }
            }, "scaleBox")
            box.scaleBox = true
            const boxHovered = Hud.contains(box, mouseX, mouseY)
            ZRenderLib.drawRoundedRect(drawContext, boxX, y + 2, scaleWidth, BAR_HEIGHT - 4, 3, editing ? colors.light : boxHovered ? colors.tertiary : colors.dark)
            const boxText = editing ? `${editor.scaleInput.text}${Date.now() % 1000 < 500 ? "_" : ""}` : `${state.scale.toFixed(2)}x`
            ZRenderLib.drawGUIString(drawContext, boxText, boxX + 4, y + 4, editing ? colors.text : colors.secondaryText, 1, false, Hud.textShadow(), 512)

            drawButtonRow(drawContext, buttons, sliderX + SLIDER_WIDTH + 6 + scaleWidth + 6, y + 2, mouseX, mouseY)
        },
    }
}

const menuHuds = () => {
    const availableHuds = []
    Hud.getHuds().forEach(hud => {
        if (!hud.isAvailable()) return
        availableHuds.push(hud)
    })
    availableHuds.sort((a, b) => a.getTitle().localeCompare(b.getTitle()))
    return availableHuds
}

const setFeature = (hud, on) => {
    hud.setFeatureOn(on)
}

const drawDisplaysMenu = (drawContext, anchor, mouseX, mouseY) => {
    const rows = []
    let titleWidth = 0
    let statusWidth = 0
    menuHuds().forEach(hud => {
        const on = hud.isFeatureOn()
        const title = hud.getTitle()
        const status = !on ? "Off" : hud.state.minimized ? "Minimized" : ""
        titleWidth = Math.max(titleWidth, Hud.textWidth(title))
        statusWidth = Math.max(statusWidth, Hud.textWidth(status))
        rows.push({
            hud,
            on,
            toggleable: hud.canToggleFeature(),
            title,
            status,
        })
    })
    if (rows.length == 0) return
    const colors = Hud.getColors()
    const width = Math.max(anchor.width, 6 + 9 + 5 + titleWidth + 12 + statusWidth + 6)
    const height = rows.length * MENU_ROW_HEIGHT + 6
    const x = Math.floor(Math.min(Math.max(anchor.x + (anchor.width - width) / 2, SCREEN_MARGIN), editor.screenWidth - width - SCREEN_MARGIN))
    const y = anchor.y - height - 3
    drawPanelFrame(drawContext, x, y, width, height, () => { })
    rows.forEach((row, index) => {
        const rowY = y + 3 + index * MENU_ROW_HEIGHT
        const rowRect = { x: x + 2, y: rowY, width: width - 4, height: MENU_ROW_HEIGHT }
        const hovered = row.toggleable && Hud.contains(rowRect, mouseX, mouseY)
        if (row.toggleable) {
            addControl(rowRect.x, rowRect.y, rowRect.width, rowRect.height, () => {
                click()
                setFeature(row.hud, !row.on)
            }, `display-${row.hud.id}`)
        }
        if (hovered) {
            ZRenderLib.drawRoundedRect(drawContext, rowRect.x, rowRect.y, rowRect.width, rowRect.height, 2, colors.dark)
        }
        const boxX = x + 6
        const boxY = rowY + 1.5
        ZRenderLib.drawRoundedRect(drawContext, boxX, boxY, 9, 9, 2, row.on ? colors.primary : [0, 0, 0, 170])
        if (row.on) {
            ZRenderLib.drawGUILine(drawContext, boxX + 2, boxY + 4.5, boxX + 4, boxY + 6.5, colors.text, 1)
            ZRenderLib.drawGUILine(drawContext, boxX + 4, boxY + 6.5, boxX + 7, boxY + 2.5, colors.text, 1)
        }
        const textColor = row.toggleable || row.on ? (hovered ? ZRenderLib.YELLOW : colors.text) : colors.secondaryText
        ZRenderLib.drawGUIString(drawContext, row.title, boxX + 9 + 5, rowY + 2, textColor, 1, false, Hud.textShadow(), 512)
        ZRenderLib.drawGUIString(drawContext, row.status, x + width - 6 - Hud.textWidth(row.status), rowY + 2, colors.secondaryText, 1, false, Hud.textShadow(), 512)
    })
}

const createHintPanel = () => {
    const width = Hud.textWidth(HINT) + 10
    return {
        width,
        height: BAR_HEIGHT,
        draw: (drawContext, x, y) => {
            const colors = Hud.getColors()
            ZRenderLib.drawRoundedRect(drawContext, x, y + 1.5, width, 13, 4, [0, 0, 0, 150])
            ZRenderLib.drawGUIString(drawContext, HINT, x + 5, y + 4, colors.secondaryText, 1, false, Hud.textShadow(), 512)
        },
    }
}

const overlapArea = (a, b) => {
    const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
    const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
    return width > 0 && height > 0 ? width * height : 0
}

const drawPanels = (drawContext, selectedEntry, mouseX, mouseY) => {
    editor.panels = []
    const gap = 4
    const panels = [createGlobalPanel(mouseX, mouseY), selectedEntry ? createToolbarPanel(selectedEntry, mouseX, mouseY) : createHintPanel()]
    let height = gap * (panels.length - 1)
    panels.forEach(panel => {
        height += panel.height
    })
    let y = editor.screenHeight - PANEL_BOTTOM_OFFSET - height
    let menuAnchor = null
    panels.forEach(panel => {
        const x = Math.floor((editor.screenWidth - panel.width) / 2)
        panel.draw(drawContext, x, Math.floor(y))
        if (panel.global) {
            menuAnchor = { x, y: Math.floor(y), width: panel.width, height: panel.height }
        }
        y += panel.height + gap
    })
    if (editor.menuOpen && menuAnchor) {
        drawDisplaysMenu(drawContext, menuAnchor, mouseX, mouseY)
    }
}

const drawLinks = (drawContext) => {
    const colors = Hud.getColors()
    const drag = editor.drag
    if (drag && drag.dock) {
        const parentRect = drag.dock.hud.rect
        Hud.drawOutline(drawContext, parentRect.x, parentRect.y, parentRect.width, parentRect.height, ZRenderLib.YELLOW)
        drawLink(drawContext, drag.hud.rect, parentRect, drag.dock, ZRenderLib.YELLOW)
    }
    editor.entries.forEach(entry => {
        if (drag && drag.hud == entry.hud) return
        const parent = entry.hud.getParent()
        if (!parent || !findEntry(parent)) return
        drawLink(drawContext, entry.rect, parent.rect, entry.hud.state.attach, colors.primary)
    })
}

const drawGuides = (drawContext) => {
    const colors = Hud.getColors()
    editor.guides.forEach(guide => {
        const color = guide.kind == "screen" ? SCREEN_GUIDE_COLOR : colors.primary
        if (guide.vertical) {
            ZRenderLib.drawRect(drawContext, guide.position - 0.5, guide.from, 1, guide.to - guide.from, color)
        } else {
            ZRenderLib.drawRect(drawContext, guide.from, guide.position - 0.5, guide.to - guide.from, 1, color)
        }
    })
}

const drawEntry = (drawContext, entry) => {
    const colors = Hud.getColors()
    const rect = entry.rect
    if (rect.minimized) {
        Hud.drawMinimized(drawContext, entry.hud, rect, entry.hud == editor.hovered, false)
    } else {
        Hud.drawContent(drawContext, entry.content, rect)
    }
    const selected = entry.hud == editor.selected
    const hovered = entry.hud == editor.hovered
    const outline = selected ? colors.primary : hovered ? [255, 255, 255, 170] : [255, 255, 255, 60]
    Hud.drawOutline(drawContext, rect.x, rect.y, rect.width, rect.height, outline)
}

const placeLabel = (hud, rect, width) => {
    const above = rect.y - LABEL_HEIGHT
    const below = rect.y + rect.height + 2
    const left = rect.x
    const right = rect.x + rect.width - width
    const candidates = [[left, above], [left, below], [right, above], [right, below]]
    let best = null
    let bestScore = Infinity
    for (let i = 0; i < candidates.length; i++) {
        let x = Math.min(Math.max(candidates[i][0], 0), editor.screenWidth - width)
        let y = candidates[i][1]
        if (y < 0 || y + LABEL_HEIGHT > editor.screenHeight) continue
        let box = { x, y: y - 1, width, height: LABEL_HEIGHT }
        let score = 0
        editor.entries.forEach(entry => {
            if (entry.hud != hud) {
                score += overlapArea(box, entry.rect)
            }
        })
        if (score == 0) return { x, y }
        if (score < bestScore) {
            bestScore = score
            best = { x, y }
        }
    }
    return best ?? { x: rect.x, y: Math.max(0, above) }
}

const drawLink = (drawContext, childRect, parentRect, link, color) => {
    const guiScale = editor.guiScale
    const grid = (value) => Math.round(value * guiScale) / guiScale
    if (link.parentY != link.selfY) {
        const from = grid(Math.max(childRect.x, parentRect.x))
        const to = grid(Math.min(childRect.x + childRect.width, parentRect.x + parentRect.width))
        const seam = grid(link.parentY == 1 ? parentRect.y + parentRect.height : parentRect.y)
        ZRenderLib.drawRect(drawContext, from, seam, Math.max(0, to - from) + 1, 1, color)
    } else {
        const from = grid(Math.max(childRect.y, parentRect.y))
        const to = grid(Math.min(childRect.y + childRect.height, parentRect.y + parentRect.height))
        const seam = grid(link.parentX == 1 ? parentRect.x + parentRect.width : parentRect.x)
        ZRenderLib.drawRect(drawContext, seam, from, 1, Math.max(0, to - from) + 1, color)
    }
}

const drawEntryControls = (drawContext, entry, mouseX, mouseY) => {
    const colors = Hud.getColors()
    const hud = entry.hud
    const rect = entry.rect
    const state = hud.state
    const label = rect.minimized ? hud.getTitle() : `${hud.getTitle()} §7${state.scale.toFixed(2)}x`
    const labelPosition = placeLabel(hud, rect, ZRenderLib.getStringWidth(label))
    ZRenderLib.drawGUIString(drawContext, label, labelPosition.x, labelPosition.y, colors.text, 1, false, true, 512)

    if (rect.minimized) {
        const expandButton = hud.minimizeButton()
        addControl(expandButton.x, expandButton.y, expandButton.width, expandButton.height, () => {
            click()
            toggleMinimized(hud)
        }, `minimize-${hud.id}`)
        Hud.drawIconButton(drawContext, expandButton, "expand", Hud.contains(expandButton, mouseX, mouseY))
    } else {
        const closeButton = hud.closeButton()
        const canDisable = hud.canToggleFeature()
        const minimizeButton = canDisable ? { x: closeButton.x - Hud.BUTTON_SIZE - 1, y: closeButton.y, width: Hud.BUTTON_SIZE, height: Hud.BUTTON_SIZE } : closeButton
        if (canDisable) {
            addControl(closeButton.x, closeButton.y, closeButton.width, closeButton.height, () => {
                click()
                disableDisplay(hud)
            }, `close-${hud.id}`)
            Hud.drawIconButton(drawContext, closeButton, "close", Hud.contains(closeButton, mouseX, mouseY))
        }
        addControl(minimizeButton.x, minimizeButton.y, minimizeButton.width, minimizeButton.height, () => {
            click()
            toggleMinimized(hud)
        }, `minimize-${hud.id}`)
        Hud.drawIconButton(drawContext, minimizeButton, "minimize", Hud.contains(minimizeButton, mouseX, mouseY))
    }

    if (hud != editor.selected || rect.minimized) return
    const handle = { x: rect.x + rect.width - HANDLE_SIZE + 1, y: rect.y + rect.height - HANDLE_SIZE + 1, width: HANDLE_SIZE, height: HANDLE_SIZE }
    addControl(handle.x - 2, handle.y - 2, handle.width + 4, handle.height + 4, () => startScale(entry))
    const handleHovered = Hud.contains({ x: handle.x - 2, y: handle.y - 2, width: handle.width + 4, height: handle.height + 4 }, mouseX, mouseY) || (editor.drag != null && editor.drag.type == "scale")
    ZRenderLib.drawRect(drawContext, handle.x - 1, handle.y - 1, handle.width + 2, handle.height + 2, [0, 0, 0, 200])
    ZRenderLib.drawRect(drawContext, handle.x, handle.y, handle.width, handle.height, handleHovered ? ZRenderLib.YELLOW : colors.primary)
}

const controlAt = (mouseX, mouseY) => {
    for (let i = editor.controls.length - 1; i >= 0; i--) {
        if (Hud.contains(editor.controls[i], mouseX, mouseY)) return editor.controls[i]
    }
    return null
}

const releasePressedControl = (mouseX, mouseY) => {
    const control = controlAt(mouseX, mouseY)
    const pressedControlID = editor.pressedControlID
    editor.pressedControlID = null
    if (control && control.clickID == pressedControlID) {
        control.onPress(mouseX, mouseY)
    }
}

const entryAt = (mouseX, mouseY) => {
    for (let i = 0; i < editor.panels.length; i++) {
        if (Hud.contains(editor.panels[i], mouseX, mouseY)) return null
    }
    for (let i = editor.entries.length - 1; i >= 0; i--) {
        let entry = editor.entries[i]
        if (Hud.contains(entry.rect, mouseX, mouseY)) return entry
    }
    return null
}

const drawOrder = () => {
    const entries = editor.entries.slice()
    entries.sort((a, b) => {
        if (a.hud == editor.selected) return 1
        if (b.hud == editor.selected) return -1
        return 0
    })
    return entries
}

gui.registerDraw((drawContext, mouseX, mouseY) => {
    const screenSize = ZRenderLib.getScreenSize()
    editor.screenWidth = screenSize.width
    editor.screenHeight = screenSize.height
    editor.guiScale = ZRenderLib.getGUIScale()
    if (editor.pressedControlID && !ZKeys.isLeftMouseButtonDown()) {
        releasePressedControl(mouseX, mouseY)
    }
    editor.controls = []

    if (editor.drag && !ZKeys.isLeftMouseButtonDown()) {
        finishDrag(true)
    }
    buildEntries()
    updateDrag(mouseX, mouseY)

    const ordered = drawOrder()
    editor.entries = ordered
    const hoveredHit = editor.drag ? null : entryAt(mouseX, mouseY)
    editor.hovered = editor.drag ? editor.drag.hud : hoveredHit ? hoveredHit.hud : null

    ZRenderLib.drawRectRGBA(drawContext, 0, 0, editor.screenWidth, editor.screenHeight, 0, 0, 0, 110)
    ZRenderLib.drawRect(drawContext, Math.floor(editor.screenWidth / 2), 0, 1, editor.screenHeight, [255, 255, 255, 20])
    ZRenderLib.drawRect(drawContext, 0, Math.floor(editor.screenHeight / 2), editor.screenWidth, 1, [255, 255, 255, 20])
    getLandmarks().forEach(landmark => Hud.drawOutline(drawContext, landmark.x, landmark.y, landmark.width, landmark.height, LANDMARK_COLOR))

    ordered.forEach(entry => drawEntry(drawContext, entry))
    drawGuides(drawContext)
    drawLinks(drawContext)

    const selectedEntry = editor.selected ? findEntry(editor.selected) : null
    const hoveredEntry = editor.hovered && editor.hovered != editor.selected ? findEntry(editor.hovered) : null
    if (hoveredEntry) {
        drawEntryControls(drawContext, hoveredEntry, mouseX, mouseY)
    }
    if (selectedEntry) {
        drawEntryControls(drawContext, selectedEntry, mouseX, mouseY)
    }

    drawPanels(drawContext, selectedEntry, mouseX, mouseY)
    if (ordered.length == 0) {
        const message = "No HUDs are enabled."
        const colors = Hud.getColors()
        ZRenderLib.drawGUIString(drawContext, message, (editor.screenWidth - Hud.textWidth(message)) / 2, editor.screenHeight / 2 - 4, colors.text, 1, false, true, 512)
    }
})

gui.registerClicked((mouseX, mouseY, button) => {
    if (!Hud.isLeftMouseButton(button) || editor.drag) return
    const pressed = controlAt(mouseX, mouseY)
    if (editor.scaleInput && !(pressed && pressed.scaleBox)) {
        commitScaleInput()
    }
    if (pressed && pressed.clickID) {
        editor.pressedControlID = pressed.clickID
        return
    }
    if (pressed) {
        pressed.onPress(mouseX, mouseY)
        return
    }
    if (editor.menuOpen) {
        editor.menuOpen = false
        return
    }
    const entry = entryAt(mouseX, mouseY)
    if (!entry) {
        editor.selected = null
        return
    }
    editor.selected = entry.hud
    startMove(entry, mouseX, mouseY)
})

gui.registerMouseReleased(() => finishDrag(true))

gui.registerScrolled((mouseX, mouseY, direction) => {
    if (editor.drag) return
    const hit = entryAt(mouseX, mouseY)
    const target = hit ? hit.hud : editor.selected
    if (!target) return
    scaleBy(target, direction)
})

register("guiKey", (name, keyCode, screen, event) => {
    if (!gui.isOpen()) return
    const ctrl = ZKeys.isCtrlDown()
    if (editor.scaleInput) {
        typeScaleInput(keyCode)
        cancel(event)
        return
    }
    const target = editor.selected ?? editor.hovered
    switch (keyCode) {
        case KEY.ESCAPE:
            if (editor.drag) {
                finishDrag(false)
            } else if (editor.menuOpen) {
                editor.menuOpen = false
            } else {
                closeEditor()
            }
            break
        case KEY.LEFT:
            if (target) {
                nudge(target, -1, 0)
            }
            break
        case KEY.RIGHT:
            if (target) {
                nudge(target, 1, 0)
            }
            break
        case KEY.UP:
            if (target) {
                nudge(target, 0, -1)
            }
            break
        case KEY.DOWN:
            if (target) {
                nudge(target, 0, 1)
            }
            break
        case KEY.Z:
            if (!ctrl) return
            if (ZKeys.isShiftDown()) {
                redo()
            } else {
                undo()
            }
            break
        case KEY.Y:
            if (!ctrl) return
            redo()
            break
        case KEY.DELETE:
            if (target) {
                disableDisplay(target)
            }
            break
        case KEY.M:
            if (target) {
                toggleMinimized(target)
            }
            break
        case KEY.R:
            if (target) {
                resetHuds([target])
            }
            break
        case KEY.TAB:
            cycleSelection(ZKeys.isShiftDown())
            break
        default:
            return
    }
    cancel(event)
})

export const openEditor = (options = {}) => {
    editor.returnTo = options.returnTo ?? null
    editor.selected = options.selected ?? null
    editor.hovered = null
    editor.drag = null
    editor.guides = []
    editor.controls = []
    editor.panels = []
    editor.pressedControlID = null
    editor.undo = []
    editor.redo = []
    editor.lastEdit = null
    editor.menuOpen = false
    editor.scaleInput = null
    gui.open()
}

export const isEditorOpen = () => gui.isOpen()
