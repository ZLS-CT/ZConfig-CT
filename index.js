import * as ZRenderLib from "../ZRenderLib/index"
import { modulesFolderPath, isNullOrUndefined, ReadJSONFile, WriteFileAtomic, RegisterReloadSave } from "ZCore"

import * as Variables from "./variables"
import * as Utils from "./utils"
import * as Elements from "./elements"
import * as Hud from "./hud"
import * as HudEditor from "./hudEditor"

const searchIcon = ZRenderLib.loadImageFromFile(`${modulesFolderPath}/${Variables.moduleName}/assets/UISearchIcon.png`)
const insetSpacing = 1
const doubleInsetSpacing = insetSpacing * 2

let currentOpenedGUI = null
let tooltipFade
const createScrollSection = () => {
    return {
        scroll: 0,
        buffer: 0,
        x: 0,
        max: 0,
        time: 0,
    }
}

const GetElementName = (element) => {
    if (typeof element.name == "function") {
        return element.name(element)
    }
    return element.name
}
const GetElementDescription = (element) => {
    if (typeof element.description == "function") {
        return element.description(element)
    }
    return element.description
}

export class ZConfigSettings {
    autosave(saveIntervalMinutes) {
        register("step", () => this.data.save()).setDelay(60 * saveIntervalMinutes)
        register("gameUnload", () => this.data.save())
        RegisterReloadSave(() => this.data.save())
    }

    isOpen() {
        return this.gui.isOpen() || Variables.globalConfig.gui.isOpen()
    }

    checkDependencies(requires) {
        if (!requires || requires.length == 0) return true
        for (let i = 0; i < requires.length; i++) {
            let requiresData = requires[i]
            if (!this.checkDependency(requiresData)) return false
        }
        return true
    }
    checkDependency(requiresData) {
        const dependsOnVarName = Object.keys(requiresData)[0]
        const dependsOnValue = requiresData[dependsOnVarName]
        const dependsOnOption = this.data.persistent[dependsOnVarName]

        if (!dependsOnOption) return false
        if (typeof dependsOnValue == "function") {
            return dependsOnValue(dependsOnOption.value)
        }
        return dependsOnOption.value == dependsOnValue
    }

    IsElementHidden(element) {
        if (element.hidden) return true
        if (element.hideIf) {
            if (element.hideIf(this.data.persistent[element.varname].value)) return true
        }
        if (!this.checkDependencies(element.requires)) return true
        return false
    }

    ResetOption(optionOrVarname) {
        if (typeof optionOrVarname == "string") {
            optionOrVarname = this.data.allOptions[optionOrVarname]
        }
        const option = optionOrVarname
        if (!option || !option.canReset) return
        option.old = JSON.parse(JSON.stringify(option.value))
        if (option.type == "list") {
            for (let key in option.value) {
                if (!(key in option.placeholder)) {
                    delete option.value[key]
                    Utils.RemoveOptionByVarName(option.options, key)
                }
            }
            for (let key in option.placeholder) {
                option.value[key] = option.placeholder[key]
            }
        } else {
            option.value = JSON.parse(JSON.stringify(option.placeholder))
            if (option.type == "keybind") {
                Utils.getInput(option).reset(option.placeholder)
                option.extraPersistent = JSON.parse(JSON.stringify(option.extra.persistentPlaceholder))
                Utils.getInput(option).activateInMenus = Elements.isKeybindActiveInMenus(option)
            } else {
                this.RefreshOptionInput(option)
            }
        }
        option.changed = true
    }

    RefreshOptionInput(option) {
        if (isNullOrUndefined(option.value)) return
        if (option.type == "color") {
            Utils.ResetColorPickerFromRGB(option, option.value)
        } else if (option.type == "slider") {
            Utils.UpdateInputFieldText(option, `${option.value}${option.extra.isPercent ? "%" : ""}`)
        } else if (option.type == "text") {
            Utils.UpdateInputFieldText(option, option.value)
        } else if (option.type == "keybind") {
            const input = Utils.getInput(option)
            if (!input) return
            input.reset(option.value)
            option.extraPersistent.isMouseKey = input.isMouseKey
            option.extraPersistent.modifiers = input.modifiers
        }
    }

    callOnChanged(option, oldValue = null) {
        if (this.listeners[option.varname || GetElementName(option)]) {
            const newOldValue = option.old ?? oldValue
            const isSame = typeof newOldValue == "object" && newOldValue != null
                ? JSON.stringify(newOldValue) == JSON.stringify(option.value)
                : newOldValue == option.value
            if (isSame) return
            this.listeners[option.varname || GetElementName(option)].forEach(callback => {
                callback(option, newOldValue, option.value)
            })
        }
    }
    addDependency(optionOrVarname, dependsOnVarname, dependsOnValue) {
        if (!optionOrVarname) {
            throw new Error("No option or varname provided to addDependency")
        }
        if (!dependsOnVarname) {
            throw new Error("No dependsOn varname provided to addDependency")
        }
        if (dependsOnValue == undefined) {
            throw new Error("No dependsOnValue provided to addDependency")
        }
        if (typeof optionOrVarname == "string") {
            optionOrVarname = this.data.allOptions[optionOrVarname]
        }
        const option = optionOrVarname

        if (!option) {
            throw new Error(`option \`${optionOrVarname}\` does not exist in module \`${this.moduleName}\``)
        }
        if (!this.data.allOptions[dependsOnVarname]) {
            throw new Error(`dependsOn \`${dependsOnVarname}\` does not exist in module \`${this.moduleName}\``)
        }

        option.requires = option.requires ?? []
        option.requires.push({ [dependsOnVarname]: dependsOnValue })
        return this
    }
    setCategoryDescription(categoryName, description) {
        if (!categoryName) {
            throw new Error("No category name provided to setCategoryDescription")
        }
        description = description ?? ""
        let found = false
        Object.values(this.data.groups).forEach(group => {
            Object.keys(group).forEach(category => {
                if (categoryName == category) {
                    group[category].description = description
                    found = true
                }
            })
        })
        if (!found) {
            throw new Error(`Category \`${categoryName}\` does not exist in module \`${this.moduleName}\``)
        }
        return this
    }
    setSubcategoryDescription(subcategoryName, description) {
        if (!subcategoryName) {
            throw new Error("No subcategory name provided to setSubcategoryDescription")
        }
        description = description ?? ""
        let found = false
        Object.values(this.data.groups).forEach(group => {
            Object.values(group).forEach(category => {
                Object.keys(category["subcategories"]).forEach(subcategoryKey => {
                    if (subcategoryName == subcategoryKey) {
                        category["subcategories"][subcategoryKey].description = description
                        found = true
                    }
                })
            })
        })
        if (!found) {
            throw new Error(`Subcategory \`${subcategoryName}\` does not exist in module \`${this.moduleName}\``)
        }
        return this
    }
    addHeaderButton(button) {
        if (!button.name) {
            throw new Error("No name provided to addHeaderButton")
        }
        if (!button.onPress) {
            throw new Error("No onPress function provided to addHeaderButton")
        }
        this.headerButtons.push(button)
        register("gameUnload", () => {
            const index = this.headerButtons.indexOf(button)
            if (index != -1) this.headerButtons.splice(index, 1)
        })
        return this
    }
    openPopup(popup) {
        this.closePopup()
        this.popup = popup
    }
    closePopup() {
        const popup = this.popup
        this.popup = null
        if (popup && popup.onClosed) {
            popup.onClosed()
        }
    }
    addGroupSorter(sortingFunction) {
        if (typeof sortingFunction != "function") {
            throw new Error("addGroupSorter parameter sortingFunction must be a function")
        }
        this.data.groupSorter = sortingFunction
        this._layoutCache = null
        return this
    }
    addCategorySorter(sortingFunction) {
        if (typeof sortingFunction != "function") {
            throw new Error("addCategorySorter parameter sortingFunction must be a function")
        }
        this.data.categorySorter = sortingFunction
        this._layoutCache = null
        return this
    }
    addSubcategorySorter(sortingFunction) {
        if (typeof sortingFunction != "function") {
            throw new Error("addSubcategorySorter parameter sortingFunction must be a function")
        }
        this.data.subcategorySorter = sortingFunction
        this._layoutCache = null
        return this
    }
    addSettingSorter(sortingFunction) {
        if (typeof sortingFunction != "function") {
            throw new Error("addSettingSorter parameter sortingFunction must be a function")
        }
        this.data.settingSorter = sortingFunction
        this._layoutCache = null
        return this
    }

    _buildSortedSubcategories(subcategoriesObj, isSearch = false) {
        if (!subcategoriesObj) return []
        const subEntries = Object.entries(subcategoriesObj)
        if (this.data.subcategorySorter && !isSearch) {
            subEntries.sort((a, b) => this.data.subcategorySorter(a, b))
        }
        const settingSorter = this.data.settingSorter
        const result = []
        for (let s = 0; s < subEntries.length; s++) {
            let subName = subEntries[s][0]
            let subData = subEntries[s][1]
            let elements = Object.values(subData.elements)
            if (settingSorter) {
                elements.sort((a, b) => settingSorter(a, b))
            } else {
                elements.sort((a, b) => a.orderIndex - b.orderIndex)
            }
            let trimmedName = subName.trim()
            result.push({
                name: subName,
                trimmedName: trimmedName,
                trimmedNameWidth: trimmedName != "default" ? ZRenderLib.getStringWidth(trimmedName) : 0,
                data: subData,
                elements: elements,
            })
        }
        return result
    }

    _getLayoutCache() {
        if (this._layoutCache) return this._layoutCache
        const categoryPadding = 6
        const groupEntries = Object.entries(this.data.groups)
        if (this.data.groupSorter) {
            groupEntries.sort((a, b) => this.data.groupSorter(a, b))
        }
        let categoryWidth = Math.max(128, Utils.getLongest(Object.keys(this.data.groups)).width)
        const groups = []
        const hudElements = []
        const categorySubMap = new Map()
        for (let g = 0; g < groupEntries.length; g++) {
            let groupName = groupEntries[g][0]
            let groupData = groupEntries[g][1]
            let groupCatKeys = Object.keys(groupData)
            let groupLongest = Utils.getLongest(groupCatKeys).width + categoryPadding * 5
            if (groupLongest > categoryWidth) {
                categoryWidth = groupLongest
            }
            if (groupName == "default") continue

            let catEntries = Object.entries(groupData)
            if (this.data.categorySorter) {
                catEntries.sort((a, b) => this.data.categorySorter(a, b))
            }
            let categories = []
            for (let c = 0; c < catEntries.length; c++) {
                let catName = catEntries[c][0]
                let catData = catEntries[c][1]
                if (catName == "default" || !catData.subcategories) continue
                let subcategories = this._buildSortedSubcategories(catData.subcategories)
                categorySubMap.set(catData, subcategories)
                for (let s = 0; s < subcategories.length; s++) {
                    let elems = subcategories[s].elements
                    for (let e = 0; e < elems.length; e++) {
                        if (elems[e].type == "hud") {
                            hudElements.push(elems[e])
                        }
                    }
                }
                categories.push({
                    name: catName,
                    trimmedName: catName.trim(),
                    label: `» ${catName.trim()}`,
                    data: catData,
                    subcategories: subcategories,
                })
            }
            groups.push({
                name: groupName,
                label: `${groupName.trim()} »`,
                categories: categories,
            })
        }
        this._layoutCache = {
            categoryWidth,
            groups,
            hudElements,
            categorySubMap,
        }
        return this._layoutCache
    }

    buildSearchIndex() {
        const index = []
        Object.entries(this.data.groups).forEach(([groupName, group]) => {
            Object.entries(group).forEach(([categoryName, category]) => {
                Object.entries(category["subcategories"]).forEach(([subCategoryName, subCategory]) => {
                    Object.entries(subCategory["elements"]).forEach(([elementVarName, element]) => {
                        const elementName = GetElementName(element)
                        const elementDescription = GetElementDescription(element)
                        index.push({
                            moduleName: this.moduleName,
                            key: elementVarName,
                            item: element,
                            nameText: `${elementName}`.toLowerCase(),
                            searchText: (elementName + ' ' + elementDescription).toLowerCase(),
                        })
                    })
                })
            })
        })

        return index
    }

    GetAvailableHuds(hudOptions) {
        const available = []
        for (let i = 0; i < hudOptions.length; i++) {
            let hud = Hud.getHudForOption(hudOptions[i])
            if (hud && hud.isAvailable()) {
                available.push(hud)
            }
        }
        return available
    }

    SetOptionValue(varname, value) {
        const option = this.data.allOptions[varname]
        if (!option || option.value == value) return
        const oldValue = option.value
        option.old = oldValue
        option.value = value
        option.time = Date.now()
        option.progress = 0
        this.RefreshOptionInput(option)
        this.callOnChanged(option, oldValue)
        option.old = null
        this.data.save()
    }

    OpenHudEditor(selected = null) {
        HudEditor.openEditor({
            selected,
            returnTo: () => this.gui.open(),
        })
    }

    HasVisibleElements(categoryData) {
        const subcategoryList = Object.values(categoryData.subcategories || {})
        for (let i = 0; i < subcategoryList.length; i++) {
            let subcategory = subcategoryList[i]
            let elementList = Object.values(subcategory.elements)
            for (let j = 0; j < elementList.length; j++) {
                let element = elementList[j]
                if (!this.IsElementHidden(element)) return true
            }
        }
        return false
    }

    GetFirstVisibleCategory() {
        const groupList = Object.values(this.data.groups)
        for (let i = 0; i < groupList.length; i++) {
            let groupData = groupList[i]
            let categoryList = Object.entries(groupData)
            for (let j = 0; j < categoryList.length; j++) {
                let category = categoryList[j]
                if (this.HasVisibleElements(category[1])) return category
            }
        }
        return null
    }

    constructor(localModuleName, moduleFolder, settingsFilePath = null, autosaveIntervalMinutes = 2.5) {
        if (localModuleName == Variables.globalConfigName && !Variables.globalConfig) {
            Variables.globalConfig = this
        }
        if (!settingsFilePath) {
            settingsFilePath = `${localModuleName}.json`
        }
        const settingsPath = `${modulesFolderPath}/${moduleFolder}/${settingsFilePath}`
        this.gui = new Gui()
        this.lastOpenedGUI = null
        this.orderCounter = 0
        this.data = {
            groups: {},
            allOptions: {},
            persistent: ReadJSONFile(settingsPath) || {},
            save: () => {
                let persistentDataCopy = JSON.parse(JSON.stringify(this.data.persistent))
                const validOptions = ["type", "value", "extraPersistent"]
                Object.keys(persistentDataCopy).forEach(varname => {
                    Object.keys(persistentDataCopy[varname]).forEach(optionType => {
                        if (!validOptions.includes(optionType)) {
                            delete persistentDataCopy[varname][optionType]
                            return
                        }
                    })
                })
                WriteFileAtomic(settingsPath, JSON.stringify(persistentDataCopy, null, 4))
            },
        }
        this.moduleName = localModuleName
        this.listeners = {}
        this.headerButtons = []
        this.popup = null
        this.autosave(autosaveIntervalMinutes)

        const scroll = [
            createScrollSection(),
            createScrollSection(),
            createScrollSection(),
        ]
        const minimumPreviewWidth = 200
        let expandedOption = null

        this.gui.registerOpened(() => {
            expandedOption = null
            Utils.clearPressedElement()
            currentOpenedGUI = this.gui
            scroll.forEach(section => {
                section.scroll = section.buffer
                section.time = Date.now()
                section.clicked = false
            })
            if (lastSearchQuery == "") {
                searchBar.setText("")
            }
            if (this.selectedCategory && (this.selectedCategory[1].hasNoResults || this.HasVisibleElements(this.selectedCategory[1]))) return
            this.selectedCategory = this.GetFirstVisibleCategory()
            searchBar.setText("")
            lastSearchQuery = ""
            scroll[0].scroll = 0
            scroll[0].buffer = 0
        })
        this.gui.registerClosed(() => {
            this.closePopup()
            this.data.save()
        })
        this.gui.registerScrolled((mx, my, dir) => {
            if (this.popup) {
                if (this.popup.scroll) {
                    this.popup.scroll(dir)
                }
                return
            }
            for (let i = 0; i < scroll.length; i++) {
                let section = scroll[i]
                if (mx > section.x) {
                    section.buffer += dir * 48
                    break
                }
            }
        })

        const searchBar = new Utils.TextInput("Search...", true)
        let lastSearchQuery = ""
        let searchIndex = 0

        searchBar.onGuiKey((query) => {
            if (query == lastSearchQuery) return
            lastSearchQuery = query
            scroll[0].buffer = 0

            if (!query || query.trim() == '') {
                this.selectedCategory = this.GetFirstVisibleCategory()
                return
            }

            if (!searchIndex) {
                searchIndex = this.buildSearchIndex()
            }

            const lowerQuery = query.toLowerCase()
            const settingResults = {}
            const optionResults = {}
            const searchMatchMap = new Map()

            searchIndex.forEach(entry => {
                const searchMatch = Elements.getSearchMatch(entry.item, lowerQuery, this)
                if (searchMatch) {
                    searchMatch.isFiltered = !entry.nameText.includes(lowerQuery)
                    searchMatchMap.set(entry.key, searchMatch)
                }
                if (entry.searchText.includes(lowerQuery)) {
                    settingResults[entry.key] = entry.item
                } else if (searchMatch) {
                    optionResults[entry.key] = entry.item
                }
            })

            const allResults = {
                description: "",
                searchMatchMap: searchMatchMap,
                subcategories: {
                    default: {
                        description: "",
                        elements: settingResults,
                    },
                    "Matching Options": {
                        description: "",
                        elements: optionResults,
                    },
                },
            }
            allResults.hasNoResults = !this.HasVisibleElements(allResults)
            if (allResults.hasNoResults) {
                allResults.description = "No settings match your search."
            }
            this.selectedCategory = [
                "§7Results for §f" + query + (allResults.hasNoResults ? "" : " §7from §f" + this.moduleName),
                allResults,
            ]
        })

        register("guiKey", (char, keyCode, gui, event) => {
            if (!this.popup || keyCode != ZKeys.getKeyCode("KEY_ESCAPE")) return
            cancel(event)
            this.closePopup()
        })

        this.gui.registerDraw((drawContext, mx, my, ticks) => {
            let tooltip
            const popup = this.popup
            Utils.clearHoverArea()
            Utils.setMouseBlocked(popup != null)
            Utils.updatePressedElement()
            const isClickActive = Utils.isClickActive()
            scroll.forEach(section => {
                section.scroll += (section.buffer - section.scroll) * Math.min(1, (Date.now() - section.time) / 48)
                section.buffer = Math.max(section.max * -1, Math.min(0, section.buffer))
                section.scroll = Math.max(section.max * -1, Math.min(0, section.scroll))
                section.time = Date.now()

                if (!ZKeys.isLeftMouseButtonDown()) {
                    section.clicked = false
                }
            })

            const colors = Utils.UpdateGlobalColors()

            const screenSize = ZRenderLib.getScreenSize()
            let width = Variables.globalConfig.globalFullscreen ? screenSize.width : Math.round(screenSize.width / 1.5)
            let height = Variables.globalConfig.globalFullscreen ? screenSize.height : Math.round(screenSize.height / 1.5)

            let titleHeight = 24
            let iconWidth = 0

            if (Variables.globalConfig.globalFullscreen) {
                titleHeight += 1
                iconWidth += 1
                height -= titleHeight + 1
                width -= 2
            } else {
                titleHeight = Math.round(height / 4)
                iconWidth = Math.round(width / 4)
            }

            const categoryPadding = 6
            const layout = this._getLayoutCache()
            const categoryWidth = layout.categoryWidth

            scroll[2].x = 0
            scroll[1].x = iconWidth
            scroll[0].x = iconWidth + categoryWidth

            const moduleTitleHeight = 24
            const titleBarX = iconWidth
            const titleBarY = titleHeight - moduleTitleHeight
            const titleText = this.moduleName.trim()
            const moduleTitleWidth = ZRenderLib.getStringWidth(titleText)
            const textShadow = Variables.globalConfig.globalTextShadow
            const cPrimary = colors.primary
            const cSecondary = colors.secondary
            const cTertiary = colors.tertiary
            const cDarker = colors.darker
            const cDark = colors.dark
            const cLight = colors.light
            const cBright = colors.bright
            const cTransparent = colors.transparent
            const cText = colors.text
            const cSecondaryText = colors.secondaryText

            if (Variables.globalConfig.globalFullscreen) {
                // Outline
                ZRenderLib.drawRect(drawContext, iconWidth - insetSpacing, titleBarY - insetSpacing, width + doubleInsetSpacing, height + moduleTitleHeight + doubleInsetSpacing, cPrimary)

                // Sidebar background
                ZRenderLib.drawRect(drawContext, iconWidth, titleBarY + moduleTitleHeight, categoryWidth - 1, height, cSecondary)

                // Main content background
                ZRenderLib.drawRect(drawContext, iconWidth + categoryWidth, titleBarY + moduleTitleHeight, width - categoryWidth, height, cDarker)

                // Draw title bar
                ZRenderLib.drawRect(drawContext, titleBarX, titleBarY, width, moduleTitleHeight - 1, cSecondary)
            } else {
                // Darken Background
                if (Variables.globalConfig.globalDarkenBackground) {
                    ZRenderLib.drawRectRGBA(drawContext, 0, 0, screenSize.width, screenSize.height, 0, 0, 0, 150)
                }

                // Outline
                ZRenderLib.drawRoundedRect(drawContext, iconWidth - insetSpacing, titleBarY - insetSpacing, width + doubleInsetSpacing, height + moduleTitleHeight + doubleInsetSpacing, 8, cPrimary)

                // Sidebar background
                ZRenderLib.drawRoundedRect(drawContext, iconWidth, titleBarY + moduleTitleHeight, categoryWidth - 1, height, 7, cSecondary, ZRenderLib.FlattenRoundedRectCorner.TOP_LEFT | ZRenderLib.FlattenRoundedRectCorner.TOP_RIGHT | ZRenderLib.FlattenRoundedRectCorner.BOTTOM_RIGHT)

                // Main content background
                ZRenderLib.drawRoundedRect(drawContext, iconWidth + categoryWidth, titleBarY + moduleTitleHeight, width - categoryWidth, height, 7, cDarker, ZRenderLib.FlattenRoundedRectCorner.TOP_LEFT | ZRenderLib.FlattenRoundedRectCorner.TOP_RIGHT | ZRenderLib.FlattenRoundedRectCorner.BOTTOM_LEFT)

                // Draw title bar
                ZRenderLib.drawRoundedRect(drawContext, titleBarX, titleBarY, width, moduleTitleHeight - 1, 7, cSecondary, ZRenderLib.BOTTOM_FLAT_CORNERS)
            }

            // Draw search bar
            const searchBarHeight = 16
            const searchBarWidth = 110
            const searchBarPaddingX = 4
            const searchBarX = titleBarX + width - searchBarWidth - searchBarPaddingX - insetSpacing
            const searchBarY = titleBarY + ((moduleTitleHeight - searchBarHeight) / 2) - 0.5

            // Draw back button if in global settings
            let backButtonDisplacement = 0
            if (this.moduleName == Variables.globalConfigName && this.lastOpenedGUI != null) {
                if (ZKeys.isEscapeDown()) {
                    this.lastOpenedGUI?.open()
                }

                const backButtonPadding = 6
                const backButtonSize = 12
                const backButtonX = titleBarX + backButtonPadding
                const backButtonY = titleBarY + backButtonPadding
                backButtonDisplacement = backButtonPadding + backButtonSize

                let backButtonColor = colors.primary
                if (Utils.isMouseover(mx, my, backButtonX - insetSpacing, backButtonY - insetSpacing, backButtonSize + doubleInsetSpacing, backButtonSize + doubleInsetSpacing)) {
                    backButtonColor = colors.bright
                    if (Utils.isElementClicked("backButton")) {
                        this.lastOpenedGUI?.open()
                    }
                }

                // Draw back button
                ZRenderLib.drawRoundedRect(drawContext, backButtonX - insetSpacing, backButtonY - insetSpacing, backButtonSize + doubleInsetSpacing, backButtonSize + doubleInsetSpacing, 4, colors.tertiary)
                ZRenderLib.drawRoundedRect(drawContext, backButtonX, backButtonY, backButtonSize, backButtonSize, 3, backButtonColor)
                ZRenderLib.drawImage(drawContext, Variables.backIcon, backButtonX + 2, backButtonY + 2, 8, 8, colors.text)
            }

            // Draw header buttons
            const headerButtonSize = 16
            let headerButtonDisplacement = backButtonDisplacement
            this.headerButtons.forEach(button => {
                const buttonX = titleBarX + searchBarPaddingX + insetSpacing + headerButtonDisplacement
                const buttonY = searchBarY
                const buttonWidth = button.icon ? headerButtonSize : ZRenderLib.getStringWidth(button.name) + 8
                const isHovered = Utils.isMouseover(mx, my, buttonX, buttonY, buttonWidth, headerButtonSize)
                const buttonColor = isHovered ? button.hoverColor || colors.light : button.color || colors.primary
                const iconColor = button.iconColor || colors.text
                headerButtonDisplacement += searchBarPaddingX + buttonWidth
                if (isHovered) {
                    tooltip = {
                        line: button.hoverText || button.name,
                        x: buttonX - doubleInsetSpacing,
                        y: titleBarY + moduleTitleHeight + 8,
                    }
                }

                ZRenderLib.drawRoundedRect(drawContext, buttonX - insetSpacing, buttonY - insetSpacing, buttonWidth + doubleInsetSpacing, headerButtonSize + doubleInsetSpacing, 4, colors.tertiary)
                ZRenderLib.drawRoundedRect(drawContext, buttonX, buttonY, buttonWidth, headerButtonSize, 3, buttonColor)
                if (button.icon) {
                    ZRenderLib.drawImage(drawContext, button.icon, buttonX + 2, buttonY + 2, 12, 12, iconColor)
                } else {
                    ZRenderLib.drawGUIString(drawContext, button.name, buttonX + 4, buttonY + 4, iconColor, 1, false, textShadow, 512)
                }
                if (isHovered && Utils.isElementClicked(`headerButton-${button.name}`)) {
                    button.onPress()
                }
            })

            // Draw menu title
            ZRenderLib.drawGUIString(drawContext, titleText, ((titleBarX + insetSpacing + searchBarX + headerButtonDisplacement) / 2) - moduleTitleWidth / 2, titleBarY + (moduleTitleHeight - 8) / 2, colors.text, 1, false, Variables.globalConfig.globalTextShadow, 512)

            let searchbarColor = colors.darker
            let searchbarMouseOver = Utils.isMouseover(mx, my, searchBarX, searchBarY, searchBarWidth, searchBarHeight)
            if (Utils.isLeftMouseButtonClicked(true) && !searchbarMouseOver) {
                searchBar.isActive = false
            }
            if (searchbarMouseOver) {
                if (Utils.isElementClicked("searchBar")) {
                    searchBar.isActive = true
                }
                searchbarColor = colors.dark
            }

            ZRenderLib.drawRoundedRect(drawContext, searchBarX - insetSpacing, searchBarY - insetSpacing, searchBarWidth + doubleInsetSpacing, searchBarHeight + doubleInsetSpacing, 3, colors.tertiary)
            ZRenderLib.drawRoundedRect(drawContext, searchBarX, searchBarY, searchBarWidth, searchBarHeight, 2, searchbarColor)

            searchBar.draw(drawContext, searchBarX + 4, searchBarY + 2, width - 8, searchBarHeight / 2, 0)
            ZRenderLib.drawImage(drawContext, searchIcon, searchBarX + searchBarWidth - 12, searchBarY + (searchBarHeight - 8) / 2, 8, 8, colors.text)

            // Draw Global Settings Button
            let sidebarButtonCount = 0
            const sidebarButtonPaddingX = 6
            const sidebarButtonPaddingY = 5
            const sidebarButtonHeight = 12
            const sidebarButtonWidth = categoryWidth - sidebarButtonPaddingX * 2
            const sidebarButtonX = iconWidth + sidebarButtonPaddingX - insetSpacing
            let lastSidebarButtonY = height + titleHeight

            const showGlobalSettingsButton = !Variables.globalConfig.gui.isOpen()
            if (showGlobalSettingsButton) {
                sidebarButtonCount++
                lastSidebarButtonY -= sidebarButtonHeight + sidebarButtonPaddingY
                const globalSettingsButtonText = "Global Settings"
                const globalSettingsButtonTextWidth = ZRenderLib.getStringWidth(globalSettingsButtonText)

                let globalSettingsButtonColor = colors.primary
                let globalSettingsButtonTextColor = colors.text
                if (Utils.isMouseover(mx, my, sidebarButtonX - doubleInsetSpacing, lastSidebarButtonY - insetSpacing, sidebarButtonWidth - sidebarButtonPaddingX + doubleInsetSpacing + 1, sidebarButtonHeight + doubleInsetSpacing)) {
                    globalSettingsButtonColor = colors.light
                    globalSettingsButtonTextColor = ZRenderLib.YELLOW
                    if (Utils.isElementClicked("globalSettingsButton")) {
                        Variables.globalConfig.lastOpenedGUI = this.gui
                        Variables.globalConfig.gui?.open()
                    }
                }

                ZRenderLib.drawRoundedRect(drawContext, sidebarButtonX - insetSpacing, lastSidebarButtonY - insetSpacing, sidebarButtonWidth + doubleInsetSpacing + 1, sidebarButtonHeight + doubleInsetSpacing, 4, colors.tertiary)
                ZRenderLib.drawRoundedRect(drawContext, sidebarButtonX, lastSidebarButtonY, sidebarButtonWidth + 1, sidebarButtonHeight, 3, globalSettingsButtonColor)
                ZRenderLib.drawGUIString(drawContext, globalSettingsButtonText, sidebarButtonX + (sidebarButtonWidth + 1) / 2 - globalSettingsButtonTextWidth / 2, lastSidebarButtonY + 2, globalSettingsButtonTextColor, 1, false, Variables.globalConfig.globalTextShadow, 512)
            }

            const showEditHudButton = this.GetAvailableHuds(layout.hudElements).length > 0

            // Draw Edit HUD button
            const editHudText = "Edit HUD"
            const editHudTextWidth = ZRenderLib.getStringWidth(editHudText)

            if (showEditHudButton) {
                sidebarButtonCount++
                lastSidebarButtonY -= sidebarButtonHeight + sidebarButtonPaddingY
                let editHudButtonColor = colors.primary
                let editHudButtonTextColor = colors.text

                if (Utils.isMouseover(mx, my, sidebarButtonX - doubleInsetSpacing, lastSidebarButtonY - insetSpacing, sidebarButtonWidth + doubleInsetSpacing + 1, sidebarButtonHeight + doubleInsetSpacing)) {
                    editHudButtonColor = colors.light
                    editHudButtonTextColor = ZRenderLib.YELLOW
                    if (Utils.isElementClicked("editHudButton")) {
                        this.OpenHudEditor()
                        return
                    }
                }

                // Draw button
                ZRenderLib.drawRoundedRect(drawContext, sidebarButtonX - insetSpacing, lastSidebarButtonY - insetSpacing, sidebarButtonWidth + doubleInsetSpacing + 1, sidebarButtonHeight + doubleInsetSpacing, 4, colors.tertiary)
                ZRenderLib.drawRoundedRect(drawContext, sidebarButtonX, lastSidebarButtonY, sidebarButtonWidth + 1, sidebarButtonHeight, 3, editHudButtonColor)
                ZRenderLib.drawGUIString(drawContext, editHudText, sidebarButtonX + (sidebarButtonWidth + 1) / 2 - editHudTextWidth / 2, lastSidebarButtonY + 2, editHudButtonTextColor, 1, false, Variables.globalConfig.globalTextShadow, 512)
            }

            // Draw button divider
            const dividerWidth = 0.95
            ZRenderLib.drawRect(drawContext, sidebarButtonX + sidebarButtonWidth * (1 - dividerWidth) / 2, lastSidebarButtonY - sidebarButtonPaddingY, sidebarButtonWidth * dividerWidth, 1, colors.bright)

            const sidebarScissorX = iconWidth
            const sidebarScissorY = titleHeight
            const sidebarScissorWidth = categoryWidth
            const sidebarScissorHeight = (lastSidebarButtonY - sidebarButtonPaddingY) - sidebarScissorY
            const sidebarScissorEnabled = Variables.globalConfig.globalOptionScissor
            if (sidebarScissorEnabled) {
                ZRenderLib.enableScaledScissor(drawContext, sidebarScissorX, sidebarScissorY, sidebarScissorWidth, sidebarScissorHeight)
            }
            Utils.setHoverArea(sidebarScissorX, sidebarScissorY, sidebarScissorWidth, sidebarScissorHeight)

            let i = 0
            // Draw sidebar groups
            const sidebarScroll = scroll[1].scroll
            const sidebarBottomY = sidebarScissorY + sidebarScissorHeight
            const layoutGroups = layout.groups
            const selectedCatName = this.selectedCategory ? this.selectedCategory[0] : null
            const sidebarRowWidth = categoryWidth - categoryPadding * 3
            const sidebarBaseX = iconWidth + categoryPadding
            for (let g = 0; g < layoutGroups.length; g++) {
                let groupEntry = layoutGroups[g]
                let groupCats = groupEntry.categories
                let visibleCats = []
                for (let c = 0; c < groupCats.length; c++) {
                    let catEntry = groupCats[c]
                    let subs = catEntry.subcategories
                    let catVisible = false
                    for (let s = 0; s < subs.length && !catVisible; s++) {
                        let elems = subs[s].elements
                        for (let e = 0; e < elems.length; e++) {
                            if (!this.IsElementHidden(elems[e])) {
                                catVisible = true
                                break
                            }
                        }
                    }
                    if (catVisible) {
                        visibleCats.push(catEntry)
                    }
                }
                if (visibleCats.length == 0) continue

                let rX = sidebarBaseX

                // Draw group divider line
                if (i > 0) {
                    let divY = titleHeight + categoryPadding + (i - 0.5) * 16 + sidebarScroll + 1
                    if (divY + 2 > sidebarScissorY && divY < sidebarBottomY) {
                        ZRenderLib.drawRect(drawContext, rX + 2, divY, sidebarRowWidth - 4, 1, cBright)
                        ZRenderLib.drawRect(drawContext, rX + 3, divY + 1, sidebarRowWidth - 4, 1, cDarker)
                    }
                }

                let rY = titleHeight + categoryPadding + i * 16 + sidebarScroll
                if (rY + 14 > sidebarScissorY && rY < sidebarBottomY) {
                    ZRenderLib.drawGUIString(drawContext, groupEntry.label, rX + 4, rY, cText, 1, false, textShadow, 512)
                }
                i++

                // Draw sidebar categories
                for (let c = 0; c < visibleCats.length; c++) {
                    let catEntry = visibleCats[c]
                    let rrX = rX + categoryPadding
                    let rrY = titleHeight + categoryPadding + i * 16 + sidebarScroll
                    if (rrY + 14 > sidebarScissorY && rrY - 2 < sidebarBottomY) {
                        let isSelected = selectedCatName == catEntry.name
                        let mouseOver = Utils.isMouseover(mx, my, rrX, rrY, sidebarRowWidth, 14)
                        let hoverColor = null
                        if (mouseOver) {
                            if (Utils.isElementClicked(`category-${groupEntry.label}-${catEntry.name}`)) {
                                this.selectedCategory = [catEntry.name, catEntry.data]
                                this.selectedOption = null
                                lastSearchQuery = ""
                                scroll[0].buffer = 0
                            }
                            hoverColor = cTertiary
                        }
                        if (isSelected) {
                            hoverColor = cDark
                        }
                        if (hoverColor) {
                            ZRenderLib.drawRoundedRect(drawContext, rX, rrY - 2, sidebarRowWidth, 14, 4, hoverColor)
                        }
                        let textColor = isSelected ? cText : cSecondaryText
                        ZRenderLib.drawGUIString(drawContext, catEntry.label, rrX, rrY + 1, textColor, 1, false, textShadow, 512)
                    }
                    i++
                }

                i += 0.5
            }
            scroll[1].max = Math.max(0, categoryPadding * 2 + (i - 0.5) * 16 - sidebarScissorHeight)
            scroll[1].width = categoryWidth

            if (sidebarScissorEnabled) {
                // Test Scissor
                // ZRenderLib.drawRectRGBA(drawContext, 0, 0, 1920, 1080, 255, 0, 0, 255)

                ZRenderLib.disableScissor(drawContext)
            }

            const scrollBarWidth = 8
            const paddingX = 8
            const paddingY = 12
            let boxWidth = width - (categoryWidth + 16) - scrollBarWidth
            i = 0

            let rX = iconWidth + categoryWidth + paddingX
            let rY = titleHeight + paddingY

            const guiX = iconWidth + categoryWidth
            const guiY = titleHeight
            const guiWidth = width - categoryWidth
            const guiHeight = height
            const scissorX = guiX
            const scissorY = guiY
            const scissorWidth = guiWidth
            const scissorHeight = guiHeight
            const optionScissorEnabled = Variables.globalConfig.globalOptionScissor
            if (optionScissorEnabled) {
                ZRenderLib.enableScaledScissor(drawContext, scissorX, scissorY, scissorWidth, scissorHeight)
            }
            const visibleScrollBarWidth = scroll[0].max > 0 ? scrollBarWidth + 5 : 0
            Utils.setHoverArea(scissorX, scissorY, scissorWidth - visibleScrollBarWidth, scissorHeight)

            function isRectInViewport(x, y, width, height) {
                const x1 = x
                const y1 = y
                const x2 = x + width
                const y2 = y + height

                return (
                    x2 > scissorX &&
                    x1 < (scissorX + scissorWidth) &&
                    y2 > scissorY &&
                    y1 < (scissorY + scissorHeight)
                )
            }

            let selectedSubcategories = null
            if (this.selectedCategory) {
                selectedSubcategories = layout.categorySubMap.get(this.selectedCategory[1])
                if (!selectedSubcategories && this.selectedCategory[1]["subcategories"]) {
                    selectedSubcategories = this.selectedCategory[1]._cachedSubcategories || (this.selectedCategory[1]._cachedSubcategories = this._buildSortedSubcategories(this.selectedCategory[1]["subcategories"], this.selectedCategory[1].searchMatchMap != null))
                }
                let stillVisible = false
                if (selectedSubcategories) {
                    for (let s = 0; s < selectedSubcategories.length && !stillVisible; s++) {
                        let elems = selectedSubcategories[s].elements
                        for (let e = 0; e < elems.length; e++) {
                            if (!this.IsElementHidden(elems[e])) {
                                stillVisible = true
                                break
                            }
                        }
                    }
                }
                if (!stillVisible && !this.selectedCategory[1].hasNoResults) {
                    this.selectedCategory = this.GetFirstVisibleCategory()
                    if (!this.selectedCategory) return
                    selectedSubcategories = layout.categorySubMap.get(this.selectedCategory[1]) || this._buildSortedSubcategories(this.selectedCategory[1]["subcategories"])
                }
            }

            // Draw category title
            const contentScroll = scroll[0].scroll
            const catTitleY = titleHeight + paddingY + contentScroll
            if (catTitleY + 15 > scissorY && catTitleY - insetSpacing < scissorY + scissorHeight) {
                ZRenderLib.drawRoundedRect(drawContext, iconWidth + categoryWidth + paddingX + insetSpacing, catTitleY - insetSpacing, boxWidth - insetSpacing, 13 + doubleInsetSpacing, 4, cPrimary)
                ZRenderLib.drawRoundedRect(drawContext, iconWidth + categoryWidth + paddingX + doubleInsetSpacing, catTitleY, boxWidth - doubleInsetSpacing - insetSpacing, 13, 3, cDark)
                ZRenderLib.drawGUIString(drawContext, this.selectedCategory[0].trim(),
                    iconWidth + categoryWidth + paddingX + boxWidth / 2 - (ZRenderLib.getStringWidth(this.selectedCategory[0]) / 2),
                    catTitleY + 3,
                    cText, 1, false, textShadow, 512,
                )
            }
            i += 0.1

            // Draw category description
            if (this.selectedCategory[1].description) {
                const descriptionLines = Utils.splitIntoLines(this.selectedCategory[1].description, boxWidth - 4)
                for (let dl = 0; dl < descriptionLines.length; dl++) {
                    let y = titleHeight + paddingY + 14 + 4 + i * 12 + contentScroll
                    if (y + 12 > scissorY && y < scissorY + scissorHeight) {
                        let line = descriptionLines[dl].trim()
                        let x = (iconWidth + categoryWidth) + paddingX + (boxWidth - ZRenderLib.getStringWidth(line)) / 2
                        ZRenderLib.drawGUIString(drawContext, line, x, y, cSecondaryText, 1, false, textShadow, 512)
                    }
                    i++
                }
                i += 0.15
            }
            i += 1.6

            // Draw main content subcategories
            const subList = selectedSubcategories || []
            const searchMatchMap = this.selectedCategory[1].searchMatchMap
            const descMaxWidth = boxWidth - 4 - 16
            const outlineOptions = Variables.globalConfig.outlineOptions
            const scissorBottom = scissorY + scissorHeight
            for (let s = 0; s < subList.length; s++) {
                let subEntry = subList[s]
                let subcategoryName = subEntry.trimmedName
                let subCategoryData = subEntry.data
                let subElements = subEntry.elements
                rY = titleHeight + paddingY + i * 12 + contentScroll

                // if all settings in subcategory are hidden, skip
                let allHidden = true
                for (let e = 0; e < subElements.length; e++) {
                    if (!this.IsElementHidden(subElements[e])) {
                        allHidden = false
                        break
                    }
                }
                if (allHidden) continue

                // Draw subcategory title
                if (subcategoryName != "default") {
                    if (rY + 12 > scissorY && rY - 2 < scissorBottom) {
                        let stringWidth = subEntry.trimmedNameWidth
                        let rrX = rX + boxWidth / 2 - stringWidth / 2
                        ZRenderLib.drawRect(drawContext, rX, rY + 2, boxWidth, 1, cBright)
                        ZRenderLib.drawRect(drawContext, rrX - 2, rY + 2, stringWidth + 4, 1, cDarker)
                        ZRenderLib.drawGUIString(drawContext, "§o" + subcategoryName, Math.max(rX, rrX), rY - 1, cSecondaryText, 1, false, textShadow, 512)
                    }
                    i += 0.85
                }

                // Draw subcategory description
                if (subcategoryName != "default" && subCategoryData.description) {
                    let descriptionLines = Utils.splitIntoLines(subCategoryData.description, boxWidth - 4)
                    for (let dl = 0; dl < descriptionLines.length; dl++) {
                        let y = titleHeight + paddingY + i * 12 + contentScroll
                        if (y + 12 > scissorY && y < scissorBottom) {
                            let line = descriptionLines[dl].trim()
                            let x = rX + boxWidth / 2 - ZRenderLib.getStringWidth(line) / 2
                            ZRenderLib.drawGUIString(drawContext, line, x, y, cSecondaryText, 1, false, textShadow, 512)
                        }
                        i++
                    }
                } else {
                    i += 0.1
                }
                i += 0.5

                // Draw settings
                for (let e = 0; e < subElements.length; e++) {
                    let option = subElements[e]
                    if (this.IsElementHidden(option)) continue
                    option.searchMatch = searchMatchMap ? searchMatchMap.get(option.varname) : null

                    // Update setting height
                    let y = titleHeight + paddingY + i * 12 + contentScroll
                    let isSelectionGrid = option.type == "selectionGrid"
                    let descriptionWidth = isSelectionGrid ? descMaxWidth - Elements.getSelectionGridHeaderWidth() : descMaxWidth
                    let lines = Utils.splitIntoLines(GetElementDescription(option), descriptionWidth)
                    let gridLayout = null
                    let extraLines = 0
                    let k = 0 // offsets other options
                    let lineOffset = 0 // makes the current option box larger
                    let unorderedCombinedSize = 0
                    if (option.type == "color") {
                        extraLines = 5
                    } else if (option.type == "mccolor") {
                        extraLines = 1
                        lineOffset += 5
                        k += 0.35
                    } else if (option.type == "list") {
                        let listSize = 0
                        if (option.extra.editable) {
                            listSize = 1
                            lineOffset += 6
                            k += 0.55
                        }
                        extraLines = option.options.length + listSize
                    } else if (option.type == "unorderedList") {
                        unorderedCombinedSize = Elements.getUnorderedListLineCount(option)
                        let listSize = -1
                        if (option.extra.editable) {
                            listSize = 0
                            lineOffset += 6
                            k += 0.55
                        }
                        extraLines = Math.max(0, Math.max(option.extra.minimumHeight, unorderedCombinedSize) + listSize)
                    } else if (option.type == "dropdown" || option.type == "checkbox") {
                        let menuHeight = Elements.getMenuHeight(option, this)
                        lineOffset += menuHeight
                        k += menuHeight / 12
                    } else if (option.type == "button" || option.type == "hud") {
                        lineOffset += 4
                        k += 0.35
                    } else if (option.type == "keybind") {
                        if (option.extra.showActivateInMenusToggle) {
                            lineOffset += 16
                            k += 1.35
                        }
                    } else if (isSelectionGrid) {
                        gridLayout = Elements.getSelectionGridLayout(option, Math.floor(boxWidth - 16), this)
                        lineOffset += gridLayout.isEnabled ? gridLayout.height - 19 : -19
                        k += lineOffset / 12
                    }

                    let totalLines = lines.length + extraLines
                    let optionHeight = 35 + 12 * totalLines + lineOffset
                    let boxHeight = optionHeight
                    let resetBottom = optionHeight
                    let previewLayout = null
                    let previewX = rX + 8
                    let previewY = y + optionHeight
                    if (option.getTooltipPreviews) {
                        let previewWidth = boxWidth - 16
                        let isBesideOption = false
                        if (option.type == "dropdown" || option.type == "checkbox") {
                            let optionWidth = option.type == "dropdown" ? Elements.getDropdownWidth(option) : Elements.getCheckboxWidth(option, this)
                            isBesideOption = previewWidth - optionWidth - 10 >= minimumPreviewWidth
                            if (isBesideOption) {
                                previewWidth -= optionWidth + 10
                                previewX += optionWidth + 10
                                previewY = y + 12 + lines.length * 12
                            }
                        }
                        previewLayout = Elements.getTooltipPreviewLayout(option, Math.floor(previewWidth))
                        if (previewLayout.entries.length > 0) {
                            let previewBottom = previewY - y + previewLayout.height + 6
                            if (isBesideOption) {
                                boxHeight = Math.max(optionHeight, previewBottom + 26)
                                resetBottom = boxHeight
                            } else {
                                boxHeight = previewBottom
                            }
                        }
                    }
                    let inViewport = isRectInViewport(rX, y, boxWidth, boxHeight)
                    if (previewLayout) {
                        previewLayout.isVisible = inViewport
                    }
                    // Scroll expanded dropdown into view
                    if (option == expandedOption) {
                        expandedOption = null
                        let targetY = y - contentScroll + scroll[0].buffer
                        let topOffset = targetY - 3 - categoryPadding - scissorY
                        let bottomOffset = targetY + boxHeight + categoryPadding - scissorBottom
                        scroll[0].buffer -= Math.min(topOffset, Math.max(0, bottomOffset))
                    }

                    // Draw setting outline
                    if (outlineOptions && option.type != "markdown" && inViewport) {
                        Utils.drawRoundOutline(drawContext, rX, y, boxWidth, boxHeight, cPrimary, cDarker, 3)

                        // Draw option name cutout
                        let settingNameWidth = ZRenderLib.getStringWidth(GetElementName(option))
                        ZRenderLib.drawRect(drawContext, rX + 6, y - 3, settingNameWidth + 4, 10, cDarker)
                    }

                    let mouseOver
                    if (inViewport) {
                        mouseOver = Utils.isMouseover(mx, my, rX, y, boxWidth, boxHeight)
                        if (option.type != "markdown") {
                            // Draw Hover outline
                            if (mouseOver && !isSelectionGrid) {
                                if (outlineOptions) {
                                    ZRenderLib.drawRoundedRect(drawContext, rX, y, boxWidth, boxHeight, 3, cTransparent)
                                } else {
                                    ZRenderLib.drawRect(drawContext, rX, y, boxWidth, boxHeight, cTransparent)
                                }
                            }

                            // Draw setting name
                            ZRenderLib.drawGUIString(drawContext, GetElementName(option).trim(), rX + 8, y - 3, cText, 1, false, textShadow, 512)
                            i += 0.5

                            // Draw setting description
                            for (let li = 0; li < lines.length; li++) {
                                let line = lines[li]
                                if (line) {
                                    ZRenderLib.drawGUIString(drawContext, line.trim(), rX + 8, titleHeight + paddingY + i * 12 + contentScroll + 4, cSecondaryText, 1, false, textShadow, 512)
                                }
                                i++
                            }
                            i += extraLines
                        }
                    } else if (option.type != "markdown") {
                        i += 0.5 + totalLines
                    }
                    i += 2
                    i += k

                    // Draw reset button
                    if (option.canReset && inViewport && !isSelectionGrid) {
                        let resetColor = null
                        let resetBoxWidth = 48
                        let resetBoxHeight = 20
                        let resetBoxX = rX + boxWidth - resetBoxWidth - 1 - 4
                        let resetBoxY = y + resetBottom - resetBoxHeight - 0.5 - 4

                        if (!option.hovered && Utils.isMouseover(mx, my, resetBoxX, resetBoxY, resetBoxWidth, resetBoxHeight)) {
                            mouseOver = false
                            resetColor = cLight
                            let tooltipText = "Reset"
                            let textWidth = ZRenderLib.getStringWidth(tooltipText)
                            tooltip = {
                                line: tooltipText,
                                x: resetBoxX + textWidth / 8,
                                y: resetBoxY - 8,
                            }

                            if (Utils.isElementClicked(`${option.varname}-reset`)) {
                                this.ResetOption(option)
                            }
                        } else {
                            resetColor = cDark
                        }

                        ZRenderLib.drawRoundedRect(drawContext, resetBoxX - insetSpacing, resetBoxY - insetSpacing, resetBoxWidth + doubleInsetSpacing, resetBoxHeight + doubleInsetSpacing, 4, cPrimary)
                        ZRenderLib.drawRoundedRect(drawContext, resetBoxX, resetBoxY, resetBoxWidth, resetBoxHeight, 3, resetColor)

                        let resetText = ZRenderLib.getStringWidth("Reset")
                        ZRenderLib.drawGUIString(drawContext, "Reset", resetBoxX + (resetBoxWidth - resetText) / 2, resetBoxY + (resetBoxHeight - 8) / 2, cText, 1, false, textShadow, 512)
                    }

                    let rrY = titleHeight + paddingY + i * 12 + contentScroll
                    if (option.canReset && !option.changed && inViewport && isClickActive) {
                        if (option.type != "slider" && option.type != "color" && option.type != "list") {
                            let val = option.value
                            option.old = (val != null && typeof val == "object") ? JSON.parse(JSON.stringify(val)) : val
                        }
                    }

                    // Draw option element
                    let wasDown = option.down && !Elements.isSearchFiltered(option)
                    switch (option.type) {
                        case "button":
                            if (inViewport) {
                                Elements.drawButton(drawContext, mx, my, rX - 1, rrY - 4, boxWidth, option, mouseOver)
                            }
                            break
                        case "color":
                            if (inViewport) {
                                Elements.drawColor(drawContext, mx, my, rX + 7, rrY - 76, boxWidth - 12, option, this, mouseOver)
                            }
                            break
                        case "mccolor":
                            if (inViewport) {
                                Elements.drawMcColor(drawContext, mx, my, rX + 6, rrY - 31, option, mouseOver)
                            }
                            break
                        case "list":
                            if (inViewport) {
                                let listSizeOffset = 0
                                if (option.extra.editable) {
                                    listSizeOffset = 2
                                }
                                Elements.drawList(drawContext, mx, my, rX + 6, rrY - 7 - (option.options.length + listSizeOffset) * 12, option, mouseOver)
                            }
                            break
                        case "unorderedList":
                            if (inViewport) {
                                let listSizeOffset = -1
                                if (option.extra.editable) {
                                    listSizeOffset = 1
                                }
                                Elements.drawUnorderedList(drawContext, mx, my, rX + 6, rrY - 7 - (Math.max(option.extra.minimumHeight, unorderedCombinedSize) + listSizeOffset) * 12, boxWidth - 8, option, mouseOver, (tt) => {
                                    tooltip = tt
                                })
                            }
                            break
                        case "dropdown":
                            rrY -= k * 12
                            if (inViewport) {
                                Elements.drawDropdown(drawContext, mx, my, rX + 6, rrY - 17, option, mouseOver)
                                if (option.hovered) {
                                    mouseOver = false
                                }
                            }
                            break
                        case "text":
                            if (inViewport) {
                                Elements.drawText(drawContext, mx, my, rX + 6, rrY - 15, boxWidth - 8, option, this, mouseOver)
                            }
                            break
                        case "slider":
                            if (inViewport) {
                                Elements.drawSlider(drawContext, mx, my, rX + 11, rrY - 14, option, this, mouseOver, 100, (tt) => {
                                    tooltip = tt
                                })
                            }
                            break
                        case "switch":
                            if (inViewport) {
                                Elements.drawSwitch(drawContext, mx, my, rX + 8, rrY - 13, option, mouseOver)
                            }
                            break
                        case "checkbox":
                            rrY -= k * 12
                            if (inViewport) {
                                Elements.drawCheckbox(drawContext, mx, my, rX + 6, rrY - 17, option, this, mouseOver)
                                if (option.hovered) {
                                    mouseOver = false
                                }
                            }
                            break
                        case "keybind":
                            if (inViewport) {
                                let yOffset = 0
                                if (option.extra.showActivateInMenusToggle) {
                                    yOffset = 16
                                }
                                Elements.drawKeybind(drawContext, mx, my, rX + 6, rrY - 17 - yOffset, boxWidth - 8, option, this, mouseOver)
                            }
                            break
                        case "hud":
                            if (inViewport) {
                                Elements.drawHud(drawContext, mx, my, rX - 1, rrY - 4, boxWidth, option, mouseOver, this)
                            }
                            break
                        case "selectionGrid":
                            if (inViewport) {
                                Elements.drawSelectionGrid(drawContext, mx, my, rX + 8, y + 9, y + 13 + lines.length * 12, option, gridLayout, this, (tt) => {
                                    tooltip = tt
                                })
                            }
                            break
                        case "markdown":
                            let markdownData = Utils.drawMarkdown(mx, my, rX + 6, rrY - 33, boxWidth, option)
                            inViewport = isRectInViewport(rX, rrY - 26, boxWidth, 7 + markdownData.height)
                            if (inViewport) {
                                Utils.drawRoundOutline(drawContext, rX, rrY - 26, boxWidth, 7 + markdownData.height, colors.primary, colors.darker, 3)
                                markdownData.draw(drawContext)
                            }
                            i += markdownData.height / 12
                            i -= 2
                            break
                        default:
                            break
                    }

                    // Draw tooltip previews
                    if (previewLayout && inViewport) {
                        Elements.drawTooltipPreviews(drawContext, previewX, previewY, previewLayout)
                    }

                    if (option.down && !wasDown) {
                        expandedOption = option
                    }

                    if (option.changed) {
                        this.callOnChanged(option)
                        option.old = null
                    }
                    option.changed = false
                    i += 1.5 + (boxHeight - optionHeight) / 12
                }
            }

            if (optionScissorEnabled) {
                // Test Scissor
                // ZRenderLib.drawRectRGBA(drawContext, 0, 0, 1920, 1080, 255, 0, 0, 255)

                ZRenderLib.disableScissor(drawContext)
            }
            Utils.clearHoverArea()

            i++
            scroll[0].max = Math.max(0, (i * 12) - (height + doubleInsetSpacing))
            scroll[0].width = boxWidth + paddingX * 2

            // Draw scrollbar
            scroll.forEach((section, index) => {
                const visibleHeight = height - (categoryPadding * 4)
                const totalContentHeight = section.max + visibleHeight
                const scrollBarRatio = Math.min(visibleHeight / totalContentHeight, 1)
                if (scrollBarRatio < 1) {
                    const rX = section.x + section.width - scrollBarWidth + 4
                    const scrollBarHeight = scrollBarRatio * visibleHeight
                    const trackHeight = visibleHeight - scrollBarHeight
                    const scrollPercentage = Math.abs(section.scroll) / section.max
                    const rY = titleHeight + categoryPadding * 2 + (scrollPercentage * trackHeight)

                    // handle background
                    ZRenderLib.drawRoundedRect(
                        drawContext,
                        rX - insetSpacing,
                        rY - insetSpacing,
                        scrollBarWidth + doubleInsetSpacing,
                        scrollBarHeight + doubleInsetSpacing,
                        4,
                        colors.primary,
                    )

                    // handle
                    let handleColor = colors.tertiary
                    if (Utils.isMouseover(mx, my, rX, titleHeight, scrollBarWidth, height) || section.clicked) {
                        handleColor = colors.light
                        if (Utils.isLeftMouseButtonClicked()) {
                            section.initialY = my
                            section.clicked = true
                        }
                    }
                    ZRenderLib.drawRoundedRect(drawContext, rX, rY, scrollBarWidth, scrollBarHeight, 3, handleColor)

                    if (section.clicked) {
                        const deltaY = my - section.initialY
                        const scrollDelta = (deltaY / trackHeight) * section.max
                        section.buffer -= scrollDelta
                        section.initialY = my
                    }
                }
            })

            if (popup) {
                Utils.setMouseBlocked(false)
                popup.draw(drawContext, mx, my)
            }

            if (ZKeys.isLeftMouseButtonDown()) {
                ZKeys.setShouldClickLeft(false)
            }

            // Draw current tooltip
            if (tooltip) {
                Utils.drawTooltip(drawContext, tooltip.line, tooltip.x, tooltip.y, colors.tertiary, 255)
                tooltipFade = tooltip
                tooltipFade.time = Date.now()
            } else if (tooltipFade && Date.now() - tooltipFade.time < 150) {
                Utils.drawTooltip(drawContext, tooltipFade.line, tooltipFade.x, tooltipFade.y, colors.tertiary, 255 * (1 - (Date.now() - tooltipFade.time) / 150))
            }
        })
    }
    command(name, aliases = []) {
        this.command = name
        register("command", () => {
            this.gui.open()
        }).setName(name).setAliases(aliases)
        return this
    }
    registerListener(name, callback) {
        if (!this.listeners[name]) {
            this.listeners[name] = []
        }
        this.listeners[name].push(callback)
        return this
    }
    addParagraph(data) {
        this.addMarkdown(data)
        return this
    }
    addTextParagraph(data) {
        this.addMarkdown(data)
        return this
    }
    addMarkdown(data) {
        if (!data.value) {
            throw new Error("Markdown cannot be empty")
        }
        data.type = "markdown"
        data.canReset = false
        if (!data.extra) {
            data.extra = {}
        }
        data.extra.separate = !data.category
        if (data.extra.separate) {
            data.category = data.name
        }
        this._addOption(data)
        return this
    }
    addSlider(data) {
        data.type = "slider"
        if (!data.options) {
            data.options = [0, 100]
        }
        if (isNullOrUndefined(data.placeholder)) {
            data.placeholder = isNullOrUndefined(data.value) ? data.options[0] : data.value
        }
        if (isNullOrUndefined(data.value)) {
            data.value = data.placeholder
        }
        if (!data.extra) {
            data.extra = {
                increment: isNullOrUndefined(data.increment) ? 1 : data.increment,
                isDecimal: isNullOrUndefined(data.isDecimal) ? false : data.isDecimal,
                isPercent: isNullOrUndefined(data.isPercent) ? false : data.isPercent,
                decimalPlaces: isNullOrUndefined(data.decimalPlaces) ? 2 : data.decimalPlaces,
            }
        }
        this._addOption(data)
        return this
    }
    addText(data) {
        data.type = "text"
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? "" : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        this._addOption(data)
        return this
    }
    addTextInput(data) {
        this.addText(data)
        return this
    }
    addNumber(data) {
        data.type = "text"
        if (!data.extra) {
            data.extra = {
                number: true,
            }
        }
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? 0 : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        this._addOption(data)
        const option = this.data.persistent[data.varname || data.name]
        option.value = parseFloat(option.value) || 0
        return this
    }
    addNumberInput(data) {
        this.addNumber(data)
        return this
    }
    addPassword(data) {
        data.type = "text"
        if (!data.extra) {
            data.extra = {
                password: true,
            }
        }
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? "" : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        this._addOption(data)
        return this
    }
    addPasswordInput(data) {
        this.addPassword(data)
        return this
    }
    addCommand(data) {
        data.type = "command"
        data.canReset = false
        this._addOption(data)
        return this
    }
    addButton(data) {
        data.type = "button"
        data.canReset = false
        this._addOption(data)
        return this
    }
    addSwitch(data) {
        data.type = "switch"
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? false : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        this._addOption(data)
        return this
    }
    addToggle(data) {
        this.addSwitch(data)
        return this
    }
    addColor(data) {
        data.type = "color"
        if (!data.placeholder) {
            data.placeholder = [255, 255, 255, 255]
        }
        if (!data.value) {
            data.value = [...data.placeholder]
        }
        if (!data.extraPersistent) {
            data.extraPersistent = {}
        }
        if (!data.extra) {
            data.extra = {}
            data.extra.allowAlpha = isNullOrUndefined(data.allowAlpha) ? true : data.allowAlpha

            Utils.ResetColorPickerFromRGB(data, data.placeholder)
        }
        this._addOption(data)
        return this
    }
    addColour(data) {
        this.addColor(data)
        return this
    }
    addColorPicker(data) {
        this.addColor(data)
        return this
    }
    addColourPicker(data) {
        this.addColor(data)
        return this
    }
    addMinecraftColor(data) {
        data.type = "mccolor"
        if (!data.placeholder) {
            data.placeholder = ["", ""]
        }
        if (!data.value) {
            data.value = [...data.placeholder]
        }
        this._addOption(data)
        return this
    }
    addDropDown(data) {
        if (!data.options) {
            throw new Error("Dropdown cannot be initialized without options")
        }
        data.type = "dropdown"
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? 0 : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        this._addOption(data)
        return this
    }
    addDropdown(data) {
        this.addDropDown(data)
        return this
    }
    addSelection(data) {
        if (!data.options) {
            throw new Error("Selection cannot be initialized without options")
        }
        data.type = "dropdown"
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? data.options[0] : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        if (!data.extra) {
            data.extra = {
                selection: true,
            }
        }
        this._addOption(data)
        return this
    }
    addKeybind(data) {
        data.type = "keybind"
        if (!data.placeholder) {
            data.placeholder = isNullOrUndefined(data.value) ? "KEY_NONE" : data.value
        }
        if (!data.value) {
            data.value = data.placeholder
        }
        if (!data.extra) {
            data.extra = {
                showActivateInMenusToggle: data.showActivateInMenusToggle ?? false,
                activateInMenus: data.activateInMenus ?? false,
            }
        }
        if (!data.extraPersistent) {
            data.extraPersistent = {}
        }
        if (isNullOrUndefined(data.extraPersistent.isMouseKey)) {
            data.extraPersistent.isMouseKey = false
        }
        if (isNullOrUndefined(data.extraPersistent.modifiers)) {
            data.extraPersistent.modifiers = {
                ctrl: false,
                shift: false,
                alt: false,
            }
        }
        if (isNullOrUndefined(data.extraPersistent.activateInMenus)) {
            data.extraPersistent.activateInMenus = data.extra.activateInMenus ?? false
        }
        if (!data.extra.persistentPlaceholder) {
            data.extra.persistentPlaceholder = JSON.parse(JSON.stringify(data.extraPersistent))
        }

        data.setupCallback = (option) => {
            Elements.setupKeybind(option, this)
        }

        this._addOption(data)
        return this
    }
    addList(data) {
        data.type = "list"
        if (!data.options) {
            throw new Error("List cannot be initialized without options")
        }
        if (!data.placeholder) {
            data.placeholder = {}
        }
        if (!data.value) {
            data.value = JSON.parse(JSON.stringify(data.placeholder))
        }
        if (!data.extra) {
            data.extra = {
                editable: data.editable ?? false,
                lineIndices: data.lineIndices ?? false,
                maxLength: data.maxLength ?? null,
            }
        }
        data.options.forEach((arr, i) => {
            data.placeholder[arr[1]] = i
            data.value[arr[1]] = i
        })

        const persisted = this.data.persistent[data.varname]
        if (persisted && persisted.type == "list" && persisted.value) {
            const staticKeys = new Set()
            data.options.forEach(opt => {
                staticKeys.add(opt[1])
            })
            for (let key in persisted.value) {
                if (!staticKeys.has(key)) {
                    data.options.push([key, key])
                }
            }
        }

        this._addOption(data)
        return this
    }
    addUnorderedList(data) {
        data.type = "unorderedList"
        if (!data.options) {
            throw new Error("List cannot be initialized without options")
        }
        if (!data.placeholder) {
            data.placeholder = JSON.parse(JSON.stringify(data.options)) ?? []
        }
        if (!data.value) {
            data.value = JSON.parse(JSON.stringify(data.placeholder))
        }
        if (!data.extra) {
            data.extra = {
                editable: data.editable ?? true,
                minimumHeight: data.minimumHeight ?? 4,
                notes: data.notes ?? false,
                uppercase: data.uppercase ?? false,
            }
        }
        if (data.extra.notes && !data.extraPersistent) {
            data.extraPersistent = { notes: {} }
        }
        this._addOption(data)
        return this
    }
    getListNote(varname, value) {
        const option = this.data.persistent[varname]
        if (!option || option.type != "unorderedList") return null
        return Elements.getUnorderedListNote(option, value)
    }
    replaceListValue(varname, value, newValue) {
        const option = this.data.persistent[varname]
        if (!option || option.type != "unorderedList") return
        Elements.replaceUnorderedListValue(option, value, newValue)
        this.data.save()
    }
    addCustomList(data) {
        this.addUnorderedList(data)
        return this
    }
    addCheckbox(data) {
        data.type = "checkbox"
        if (!data.options) {
            throw new Error("Checkbox cannot be initialized without options")
        }
        if (!data.placeholder) {
            data.placeholder = []
        }
        if (!data.value) {
            data.value = [...data.placeholder]
        }
        this._addOption(data)
        return this
    }
    addMultiCheckbox(data) {
        this.addCheckbox(data)
        return this
    }
    addMultiCheckBox(data) {
        this.addCheckbox(data)
        return this
    }
    addSelectionGrid(data) {
        data.type = "selectionGrid"
        if (!data.options) {
            throw new Error("Selection grid cannot be initialized without options")
        }
        data.placeholder = {}
        data.options.forEach(row => {
            data.placeholder[row.key] = {
                selected: [...(row.selected || [])],
                always: [],
                never: [],
            }
        })
        data.value = {
            ...JSON.parse(JSON.stringify(data.placeholder)),
            ...(data.value || {}),
        }
        if (!data.extra) {
            data.extra = {
                toggleVarname: data.toggleVarname ?? null,
                alwaysLabel: data.alwaysLabel ?? "Whitelist",
                neverLabel: data.neverLabel ?? "Blacklist",
                itemsTooltip: data.itemsTooltip ?? null,
                inputPlaceholder: data.inputPlaceholder ?? "Type here...",
                uppercase: data.uppercase ?? false,
                formatItem: data.formatItem ?? null,
            }
        }

        const persisted = this.data.persistent[data.varname]
        if (persisted && persisted.type == data.type && persisted.value) {
            persisted.value = {
                ...JSON.parse(JSON.stringify(data.placeholder)),
                ...persisted.value,
            }
        }

        this._addOption(data)
        return this
    }
    addHud(data) {
        if (!data.hud) throw new Error(`Option ${data.varname ?? data.name} has no hud.`)
        data.type = "hud"
        data.placeholder = Hud.createDefaultState(data.hud)
        this._addOption(data)
        return this
    }
    addHUD(data) {
        this.addHud(data)
        return this
    }
    addCategory(name, options) {
        options.forEach(option => {
            option.category = name
            switch (option.type) {
                case "slider":
                    this.addSlider(option)
                    break
                case "text":
                    this.addText(option)
                    break
                case "button":
                    this.addButton(option)
                    break
                case "switch":
                    this.addSwitch(option)
                    break
                case "color":
                case "colour":
                    this.addColor(option)
                    break
                case "color":
                    this.addColor(option)
                    break
                default:
                    this._addOption(option)
                    break
            }
        })
    }
    runInOrder(callback) {
        callback(this)
        return this
    }
    _addOption({
        type,
        name = "Untitled",
        description = "§7No description",
        group = "default",
        category,
        subcategory = "default",
        value,
        placeholder,
        varname = name,
        options,
        extra = {},
        extraPersistent = {},
        requires = [],
        canReset = true,
        hidden = false,
        expanded = false,
        onPress = null,
        onValueChanged = null,
        hideIf = null,
        setupCallback = null,
        hud = null,
        getPreview = null,
        getTooltipPreviews = null,
    }) {
        if (type == "colour") type = "color"
        if (!category) category = "default"
        if (!this.data.groups[group]) {
            this.data.groups[group] = {}
        }
        if (!this.data.groups[group][category]) {
            this.data.groups[group][category] = {
                "description": "",
                "subcategories": {},
            }
        }
        if (!this.data.groups[group][category]["subcategories"][subcategory]) {
            this.data.groups[group][category]["subcategories"][subcategory] = {
                "description": "",
                "elements": {},
            }
        }
        if (this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname]) {
            ChatLib.chat(`§c[ZConfig] §7Option with varname §e${varname}§7 already exists in module §e${this.moduleName}§7!`)
            throw new Error(`Option with varname ${varname} already exists in module ${this.moduleName}!`)
        }

        const orderIndex = this.orderCounter++
        this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname] = {
            orderIndex: orderIndex,
            type,
            name,
            description,
            group,
            category,
            subcategory,
            value: isNullOrUndefined(value) ? placeholder : value,
            placeholder,
            varname,
            options,
            extra,
            extraPersistent,
            requires,
            hidden,
            canReset,
            onPress,
            onValueChanged,
            hideIf,
            getPreview,
            getTooltipPreviews,
        }
        if (expanded) {
            const option = this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname]
            option.down = true
            option.time = 0
            option.progress = 1
        }

        if (!this.data.persistent[varname]) {
            this.data.persistent[varname] = {}
        }

        const invalidValueTypes = ["button", "command", "markdown"]
        if (this.data.persistent[varname] && !invalidValueTypes.includes(type) && this.data.persistent[varname].type == type) {
            if (!isNullOrUndefined(this.data.persistent[varname].value)) {
                this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname].value = this.data.persistent[varname].value
            }
            if (!isNullOrUndefined(this.data.persistent[varname].extraPersistent)) {
               this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname].extraPersistent = this.data.persistent[varname].extraPersistent
            }
        }

        if (!this.data.allOptions[varname]) {
            this.data.allOptions[varname] = {}
        }
        this.data.allOptions[varname] = this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname]

        this.data.persistent[varname] = this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname]
        if (type == "hud") {
            Hud.registerHud(this.data.persistent[varname], this, hud)
        }

        if (onValueChanged) {
            this.registerListener(varname, onValueChanged)
        }

        if (setupCallback) {
            setupCallback(this.data.groups[group][category]["subcategories"][subcategory]["elements"][varname])
        }

        Object.defineProperty(this, varname ?? name, {
            get: function() {
                return this.data.persistent[varname].value
            },
            set: function(newValue) {
                this.data.persistent[varname].value = newValue
                this.RefreshOptionInput(this.data.persistent[varname])
            },
            enumerable: true,
            configurable: true,
        })
        this._layoutCache = null
    }
}
export default ZConfigSettings
