import * as ZRenderLib from "../ZRenderLib/index"
import { PlaySound, KeepOnReload } from "ZCore"
import * as Variables from "./variables"

export const MIN_SCALE = 0.25
export const MAX_SCALE = 5
export const BUTTON_SIZE = 9
export const MINIMIZED_HEIGHT = 12

const MINIMIZED_INSET = (MINIMIZED_HEIGHT - BUTTON_SIZE) / 2
const MINIMIZED_PADDING = 3
const MINIMIZED_RADIUS = 3
const BUTTON_RADIUS = 2
const MAX_ATTACH_DEPTH = 16
const ANCHORS = {
    "top-left": [0, 0],
    "top": [0.5, 0],
    "top-right": [1, 0],
    "left": [0, 0.5],
    "center": [0.5, 0.5],
    "right": [1, 0.5],
    "bottom-left": [0, 1],
    "bottom": [0.5, 1],
    "bottom-right": [1, 1],
}

const huds = KeepOnReload("huds", [])
const hudsByOption = KeepOnReload("hudsByOption", new Map())
const hudsById = KeepOnReload("hudsById", new Map())
const textWidthCache = new Map()
let isEditorOpen = () => false
let chatTargets = []
let shownContents = new Map()

const hiddenScreenRules = [
    { modId: "skyblocker", classIncludes: "profileviewer" },
    { modId: "skyblockpv" },
    { modId: "betterpv" },
    { modId: "zpv" },
]
const hiddenScreenCache = new Map()

export const addHiddenScreenRule = (rule) => {
    if (!rule || (!rule.modId && !rule.classIncludes)) return
    hiddenScreenRules.push(rule)
    hiddenScreenCache.clear()
}

const classBelongsToMod = (className, modId) => {
    const container = FabricLoader.getInstance().getModContainer(modId)
    if (!container.isPresent()) return false
    const resourcePath = className.replace(/\./g, "/") + ".class"
    return container.get().findPath(resourcePath).isPresent()
}

const matchesHiddenScreenRule = (className, rule) => {
    if (rule.classIncludes && !className.toLowerCase().includes(rule.classIncludes.toLowerCase())) return false
    if (rule.modId && !classBelongsToMod(className, rule.modId)) return false
    return true
}

export const isHiddenScreenOpen = () => {
    const screen = Client.currentGui.get()
    if (!screen) return false
    const className = `${screen.getClass().getName()}`
    if (hiddenScreenCache.has(className)) return hiddenScreenCache.get(className)
    let hidden = false
    try {
        hiddenScreenRules.forEach(rule => {
            if (matchesHiddenScreenRule(className, rule)) {
                hidden = true
            }
        })
    } catch (e) {
        hidden = false
    }
    hiddenScreenCache.set(className, hidden)
    return hidden
}

export const setEditorOpenCheck = (check) => {
    isEditorOpen = check
}

export const isLeftMouseButton = (button) => button == ZKeys.getKeyCode("LEFT_MOUSE") + ZKeys.MOUSE_KEY_OFFSET

export const getColors = () => Variables.globalColors ?? Variables.colorPresets.Default

export const textShadow = () => !Variables.globalConfig || Variables.globalConfig.globalTextShadow != false

export const textWidth = (text) => {
    let width = textWidthCache.get(text)
    if (width == undefined) {
        width = ZRenderLib.getStringWidth(text)
        textWidthCache.set(text, width)
    }
    return width
}

export const clampScale = (scale, precision = 100) => {
    const rounded = Math.round(scale * precision) / precision
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, rounded))
}

export const pickAnchor = (center, size) => {
    if (center < size / 3) return 0
    if (center > size * 2 / 3) return 1
    return 0.5
}

const PREVIEW_REFRESH_DELAY = 100
const ATTACH_KEYS = ["parentX", "parentY", "selfX", "selfY", "x", "y"]

const copyAttach = (attach) => attach ? {
    to: attach.to,
    parentX: attach.parentX,
    parentY: attach.parentY,
    selfX: attach.selfX,
    selfY: attach.selfY,
    x: attach.x,
    y: attach.y,
} : null

const attachesEqual = (a, b) => {
    if (!a || !b) return !a && !b
    if (a.to != b.to) return false
    for (let i = 0; i < ATTACH_KEYS.length; i++) {
        let key = ATTACH_KEYS[i]
        if (a[key] != b[key]) return false
    }
    return true
}

const normalizeAttach = (attach) => {
    if (!attach || !attach.to) return null
    for (let i = 0; i < ATTACH_KEYS.length; i++) {
        let key = ATTACH_KEYS[i]
        if (attach[key] == null) return null
    }
    return copyAttach(attach)
}

export const copyState = (state) => ({
    anchorX: state.anchorX,
    anchorY: state.anchorY,
    x: state.x,
    y: state.y,
    scale: state.scale,
    minimized: state.minimized,
    attach: copyAttach(state.attach),
})

export const statesEqual = (a, b) => a.anchorX == b.anchorX && a.anchorY == b.anchorY && a.x == b.x && a.y == b.y && a.scale == b.scale && a.minimized == b.minimized && attachesEqual(a.attach, b.attach)

export const createDefaultState = (def) => {
    const position = def.defaultPosition ?? {}
    const anchor = ANCHORS[position.anchor ?? "top-left"]
    if (!anchor) throw new Error(`Unknown HUD anchor "${position.anchor}"`)
    return {
        anchorX: anchor[0],
        anchorY: anchor[1],
        x: position.x ?? 0,
        y: position.y ?? 0,
        scale: clampScale(def.defaultScale ?? 1),
        minimized: false,
        attach: null,
    }
}

const normalizeState = (value, defaults) => {
    const state = copyState(defaults)
    if (value) {
        for (let key in defaults) {
            if (key != "attach" && value[key] != null) {
                state[key] = value[key]
            }
        }
        state.attach = normalizeAttach(value.attach)
    }
    state.scale = clampScale(state.scale)
    return state
}

export const contains = (rect, x, y) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height

const snapToPixel = (position, size, screenSize, guiScale) => Math.round(Math.min(Math.max(position, 0), Math.max(0, screenSize - size)) * guiScale) / guiScale

export const layoutHuds = (items, screenWidth, screenHeight, guiScale) => {
    shownContents = new Map()
    items.forEach(item => shownContents.set(item.hud, item.content))
    const resolved = new Set()
    const resolve = (hud) => {
        if (resolved.has(hud)) return hud.rect
        resolved.add(hud)
        const slot = hud.getSlot()
        const parent = slot.getShownParent()
        const parentRect = parent ? resolve(parent) : null
        return hud.layout(shownContents.get(hud), screenWidth, screenHeight, guiScale, slot.state, parentRect)
    }
    items.forEach(item => resolve(item.hud))
}

const findShownHud = (hud, depth) => {
    if (shownContents.has(hud)) return hud
    if (depth >= MAX_ATTACH_DEPTH) return null
    for (let i = 0; i < huds.length; i++) {
        let child = huds[i]
        if (child.getParent() != hud) continue
        let shown = findShownHud(child, depth + 1)
        if (shown) return shown
    }
    return null
}

export class HudElement {
    constructor(option, config, def) {
        if (!def.content) throw new Error(`HUD "${option.varname}" needs a content function.`)
        this.option = option
        this.config = config
        this.def = def
        this.id = `${config.moduleName}:${option.varname}`
        this.defaults = createDefaultState(def)
        this.rect = { x: 0, y: 0, width: 0, height: 0, scale: 1, minimized: false, radius: 0 }
        this.previewContent = null
        this.previewTime = 0
        option.placeholder = copyState(this.defaults)
        option.value = normalizeState(option.value, this.defaults)
    }

    get state() {
        return this.option.value
    }

    set state(value) {
        this.option.value = copyState(value)
    }

    getTitle() {
        const title = this.def.title ?? this.option.name
        return typeof title == "function" ? title() : title
    }

    isAvailable() {
        if (this.def.enabled && !this.def.enabled()) return false
        const option = this.option
        if (option.hidden) return false
        return !option.hideIf || !option.hideIf(option.value)
    }

    isFeatureOn() {
        return this.config.checkDependencies(this.option.requires)
    }

    isEnabled() {
        return this.isAvailable() && this.isFeatureOn()
    }

    canToggleFeature() {
        const requires = this.option.requires ?? []
        if (this.isFeatureOn()) {
            for (let i = 0; i < requires.length; i++) {
                let requirement = requires[i]
                if (this.isSwitchRequirement(requirement)) return true
            }
            return false
        }
        for (let i = 0; i < requires.length; i++) {
            let requirement = requires[i]
            let value = Object.values(requirement)[0]
            if (typeof value == "function" && !this.config.checkDependency(requirement)) return false
        }
        return true
    }

    isSwitchRequirement(requirement) {
        const varname = Object.keys(requirement)[0]
        return requirement[varname] == true && this.config.data.allOptions[varname]?.type == "switch"
    }

    setFeatureOn(on) {
        const requires = this.option.requires ?? []
        if (on) {
            requires.forEach(requirement => {
                if (this.config.checkDependencies([requirement])) return
                const varname = Object.keys(requirement)[0]
                this.config.SetOptionValue(varname, requirement[varname])
            })
            return
        }
        for (let i = requires.length - 1; i >= 0; i--) {
            if (!this.isSwitchRequirement(requires[i])) continue
            this.config.SetOptionValue(Object.keys(requires[i])[0], false)
            return
        }
    }

    isVisible() {
        return !this.def.visible || this.def.visible()
    }

    getContent(preview) {
        if (!preview) return this.def.content(false) ?? null
        const now = Date.now()
        if (now - this.previewTime >= PREVIEW_REFRESH_DELAY) {
            this.previewContent = this.def.content(true) ?? null
            this.previewTime = now
        }
        return this.previewContent
    }

    minimizedWidth() {
        return MINIMIZED_PADDING + textWidth(this.getTitle()) + 4 + BUTTON_SIZE + MINIMIZED_INSET
    }

    getParent() {
        const attach = this.state.attach
        return attach ? hudsById.get(attach.to) ?? null : null
    }

    getShownParent() {
        const parent = this.getParent()
        return parent ? findShownHud(parent, 0) : null
    }

    getSlot() {
        let slot = this
        for (let depth = 0; depth < MAX_ATTACH_DEPTH; depth++) {
            let parent = slot.getParent()
            if (!parent || shownContents.has(parent) || findShownHud(parent, 0) != this) return slot
            slot = parent
        }
        return slot
    }

    isAttachedTo(other) {
        let parent = this.getParent()
        for (let depth = 0; parent && depth < MAX_ATTACH_DEPTH; depth++) {
            if (parent == other) return true
            parent = parent.getParent()
        }
        return false
    }

    layout(content, screenWidth, screenHeight, guiScale, position, parentRect) {
        const state = this.state
        const minimized = state.minimized
        let width = 0
        let height = 0
        if (content) {
            width = minimized ? this.minimizedWidth() : content.width * state.scale
            height = minimized ? MINIMIZED_HEIGHT : content.height * state.scale
        }
        const attach = position.attach
        let x
        let y
        if (attach && parentRect) {
            x = parentRect.x + attach.parentX * parentRect.width - attach.selfX * width + attach.x
            y = parentRect.y + attach.parentY * parentRect.height - attach.selfY * height + attach.y
        } else {
            x = position.anchorX * (screenWidth - width) + position.x
            y = position.anchorY * (screenHeight - height) + position.y
        }
        const rect = this.rect
        rect.x = snapToPixel(x, width, screenWidth, guiScale)
        rect.y = snapToPixel(y, height, screenHeight, guiScale)
        rect.width = width
        rect.height = height
        rect.scale = state.scale
        rect.minimized = minimized
        rect.radius = minimized ? MINIMIZED_RADIUS : content && content.cornerRadius ? content.cornerRadius * state.scale : 0
        return rect
    }

    place(x, y, width, height, screenWidth, screenHeight, guiScale, reanchor) {
        x = snapToPixel(x, width, screenWidth, guiScale)
        y = snapToPixel(y, height, screenHeight, guiScale)
        const state = this.state
        if (reanchor) {
            state.anchorX = pickAnchor(x + width / 2, screenWidth)
            state.anchorY = pickAnchor(y + height / 2, screenHeight)
        }
        state.x = x - state.anchorX * (screenWidth - width)
        state.y = y - state.anchorY * (screenHeight - height)
        const attach = state.attach
        const parent = this.getShownParent()
        if (!attach || !parent) return
        const parentRect = parent.rect
        attach.x = x - (parentRect.x + attach.parentX * parentRect.width - attach.selfX * width)
        attach.y = y - (parentRect.y + attach.parentY * parentRect.height - attach.selfY * height)
    }

    buttonInset() {
        const rect = this.rect
        if (rect.minimized) return MINIMIZED_INSET
        return Math.min(3, Math.max(1, rect.radius - BUTTON_RADIUS))
    }

    minimizeButton() {
        return this.closeButton()
    }

    closeButton() {
        const inset = this.buttonInset()
        const rect = this.rect
        return { x: rect.x + rect.width - BUTTON_SIZE - inset, y: rect.y + inset, width: BUTTON_SIZE, height: BUTTON_SIZE }
    }
}

export const drawContent = (drawContext, content, rect) => {
    ZRenderLib.pushMatrix()
    try {
        ZRenderLib.translateMatrix(rect.x, rect.y)
        ZRenderLib.scaleMatrix(rect.scale)
        content.draw(drawContext)
    } finally {
        ZRenderLib.popMatrix()
    }
}

export const drawMinimized = (drawContext, hud, rect, highlighted, buttonHovered) => {
    const colors = getColors()
    ZRenderLib.drawRoundedRect(drawContext, rect.x, rect.y, rect.width, rect.height, MINIMIZED_RADIUS, highlighted ? [45, 45, 45, 220] : [20, 20, 20, 190])
    drawIconButton(drawContext, hud.minimizeButton(), "expand", buttonHovered)
    ZRenderLib.drawGUIString(drawContext, hud.getTitle(), rect.x + MINIMIZED_PADDING, rect.y + 2, colors.text, 1, false, textShadow(), 512)
}

export const drawOutline = (drawContext, x, y, width, height, color, thickness = 1) => {
    const guiScale = ZRenderLib.getGUIScale()
    const left = Math.round(x * guiScale) / guiScale
    const top = Math.round(y * guiScale) / guiScale
    const right = Math.round((x + width) * guiScale) / guiScale
    const bottom = Math.round((y + height) * guiScale) / guiScale
    ZRenderLib.drawRect(drawContext, left, top, right - left + thickness, thickness, color)
    ZRenderLib.drawRect(drawContext, left, bottom, right - left + thickness, thickness, color)
    ZRenderLib.drawRect(drawContext, left, top + thickness, thickness, bottom - top - thickness, color)
    ZRenderLib.drawRect(drawContext, right, top + thickness, thickness, bottom - top - thickness, color)
}

export const drawIconButton = (drawContext, rect, icon, hovered) => {
    const colors = getColors()
    const background = hovered ? colors.primary : [0, 0, 0, 170]
    const iconColor = hovered ? colors.text : [220, 220, 220, 255]
    const x = rect.x
    const y = rect.y
    const size = rect.width
    ZRenderLib.drawRoundedRect(drawContext, x, y, size, size, 2, background)
    switch (icon) {
        case "minimize":
            ZRenderLib.drawRect(drawContext, x + 2, y + size / 2, size - 4, 1, iconColor)
            break
        case "expand":
            drawOutline(drawContext, x + 2, y + 2, size - 5, size - 5, iconColor)
            break
        case "close":
            ZRenderLib.drawGUILine(drawContext, x + 2.5, y + 2.5, x + size - 2.5, y + size - 2.5, iconColor, 1)
            ZRenderLib.drawGUILine(drawContext, x + size - 2.5, y + 2.5, x + 2.5, y + size - 2.5, iconColor, 1)
            break
    }
}

const addHud = (hud) => {
    huds.push(hud)
    hudsById.set(hud.id, hud)
}

const removeHud = (hud) => {
    const index = huds.indexOf(hud)
    if (index != -1) huds.splice(index, 1)
    if (hudsById.get(hud.id) == hud) hudsById.delete(hud.id)
}

export const registerHud = (option, config, def) => {
    const hud = new HudElement(option, config, def)
    hudsByOption.set(option, hud)
    if (hudsById.has(hud.id)) {
        register("gameLoad", () => addHud(hud))
    } else {
        addHud(hud)
    }
    register("gameUnload", () => {
        removeHud(hud)
        hudsByOption.delete(option)
    })
    return hud
}

export const getHuds = () => huds

export const getHudForOption = (option) => hudsByOption.get(option) ?? null

export const getHudById = (id) => hudsById.get(id) ?? null

register("RenderHudOverlay", (drawContext) => {
    chatTargets = []
    if (huds.length == 0 || isEditorOpen() || !World.isLoaded() || isHiddenScreenOpen()) return
    const screenSize = ZRenderLib.getScreenSize()
    const guiScale = ZRenderLib.getGUIScale()
    const inChat = Client.isInChat()
    const mouseX = inChat ? Client.getMouseX() : -1
    const mouseY = inChat ? Client.getMouseY() : -1
    const items = []
    for (let i = 0; i < huds.length; i++) {
        let hud = huds[i]
        if (!hud.isVisible() || !hud.isEnabled()) continue
        let content = hud.getContent(false)
        if (content) {
            items.push({ hud, content })
        }
    }
    layoutHuds(items, screenSize.width, screenSize.height, guiScale)
    let hoveredHud = null
    if (inChat) {
        items.forEach(item => {
            if (contains(item.hud.rect, mouseX, mouseY)) {
                hoveredHud = item.hud
            }
        })
    }
    for (let i = 0; i < items.length; i++) {
        let hud = items[i].hud
        let rect = hud.rect
        let hovered = hud == hoveredHud
        if (rect.minimized) {
            drawMinimized(drawContext, hud, rect, hovered, hovered)
        } else {
            drawContent(drawContext, items[i].content, rect)
            if (hovered) {
                let button = hud.minimizeButton()
                let isButtonHovered = contains(button, mouseX, mouseY)
                drawIconButton(drawContext, button, "minimize", isButtonHovered)
                if (!isButtonHovered && items[i].content.drawTooltip) {
                    items[i].content.drawTooltip(drawContext, (mouseY - rect.y) / rect.scale, mouseX, mouseY)
                }
            }
        }
        if (inChat) {
            chatTargets.push(hud)
        }
    }
})

const getChatTarget = (mouseX, mouseY) => {
    for (let i = chatTargets.length - 1; i >= 0; i--) {
        let hud = chatTargets[i]
        let target = hud.rect.minimized ? hud.rect : hud.minimizeButton()
        if (contains(target, mouseX, mouseY)) return hud
        if (contains(hud.rect, mouseX, mouseY)) return null
    }
    return null
}

const getClickableHud = (mouseX, mouseY) => {
    for (let i = chatTargets.length - 1; i >= 0; i--) {
        let hud = chatTargets[i]
        if (!contains(hud.rect, mouseX, mouseY)) continue
        return hud.def.onClick && !hud.rect.minimized ? hud : null
    }
    return null
}

let pressedChatHud = null
register("guiMouseClick", (mouseX, mouseY, button, pressed, screen, event) => {
    if (!isLeftMouseButton(button) || !Client.isInChat()) return
    const hud = getChatTarget(mouseX, mouseY)
    if (pressed) {
        pressedChatHud = hud
        if (hud) {
            cancel(event)
            return
        }
        const clickableHud = getClickableHud(mouseX, mouseY)
        if (!clickableHud) return
        const rect = clickableHud.rect
        if (clickableHud.def.onClick((mouseX - rect.x) / rect.scale, (mouseY - rect.y) / rect.scale)) {
            cancel(event)
            PlaySound("minecraft:ui.button.click", 1, 1)
        }
        return
    }
    if (hud && hud == pressedChatHud) {
        hud.state.minimized = !hud.state.minimized
        hud.config.data.save()
        PlaySound("minecraft:ui.button.click", 1, 1)
    }
    pressedChatHud = null
})
