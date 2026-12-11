const START = 1
const CENTER = 2
const END = 4
const ALL = START | CENTER | END
const POINT_BITS = [START, CENTER, END]
const SCREEN_FRACTIONS = [0, 0.25, 0.5, 0.75, 1]

export const GAP = 2

const addRectTargets = (xs, ys, rect, kind) => {
    const right = rect.x + rect.width
    const bottom = rect.y + rect.height
    const xA = rect.y
    const xB = bottom
    const yA = rect.x
    const yB = right
    xs.push(
        { value: rect.x, mask: ALL, from: xA, to: xB, kind },
        { value: rect.x + rect.width / 2, mask: ALL, from: xA, to: xB, kind },
        { value: right, mask: ALL, from: xA, to: xB, kind },
    )
    ys.push(
        { value: rect.y, mask: ALL, from: yA, to: yB, kind },
        { value: rect.y + rect.height / 2, mask: ALL, from: yA, to: yB, kind },
        { value: bottom, mask: ALL, from: yA, to: yB, kind },
    )
    if (kind == "element") return
    xs.push(
        { value: rect.x - GAP, mask: END, from: xA, to: xB, kind, gap: true },
        { value: right + GAP, mask: START, from: xA, to: xB, kind, gap: true },
    )
    ys.push(
        { value: rect.y - GAP, mask: END, from: yA, to: yB, kind, gap: true },
        { value: bottom + GAP, mask: START, from: yA, to: yB, kind, gap: true },
    )
}

export const buildTargets = (screenWidth, screenHeight, rects, landmarks) => {
    const xs = []
    const ys = []
    for (let i = 0; i < SCREEN_FRACTIONS.length; i++) {
        let f = SCREEN_FRACTIONS[i]
        xs.push({ value: screenWidth * f, mask: ALL, from: 0, to: screenHeight, kind: "screen" })
        ys.push({ value: screenHeight * f, mask: ALL, from: 0, to: screenWidth, kind: "screen" })
    }
    xs.push({ value: GAP, mask: START, from: 0, to: screenHeight, kind: "screen", gap: true })
    xs.push({ value: screenWidth - GAP, mask: END, from: 0, to: screenHeight, kind: "screen", gap: true })
    ys.push({ value: GAP, mask: START, from: 0, to: screenWidth, kind: "screen", gap: true })
    ys.push({ value: screenHeight - GAP, mask: END, from: 0, to: screenWidth, kind: "screen", gap: true })
    for (let i = 0; i < landmarks.length; i++) {
        addRectTargets(xs, ys, landmarks[i], "landmark")
    }
    for (let i = 0; i < rects.length; i++) {
        addRectTargets(xs, ys, rects[i], "element")
    }
    return { xs, ys }
}

const snapAxis = (start, size, targets, threshold, pointMask) => {
    let best = 0
    let bestDistance = threshold
    for (let p = 0; p < 3; p++) {
        let bit = POINT_BITS[p]
        if (!(pointMask & bit)) continue
        let position = start + size * p / 2
        for (let i = 0; i < targets.length; i++) {
            let target = targets[i]
            if (!(target.mask & bit)) continue
            let delta = target.value - position
            let distance = Math.abs(delta)
            if (distance < bestDistance) {
                bestDistance = distance
                best = delta
            }
        }
    }
    return best
}

export const snapRect = (rect, targets, threshold) => ({
    dx: snapAxis(rect.x, rect.width, targets.xs, threshold, ALL),
    dy: snapAxis(rect.y, rect.height, targets.ys, threshold, ALL),
})

export const snapEnd = (start, size, targets, threshold) => snapAxis(start, size, targets, threshold, END)

export const findGuides = (rect, targets, tolerance) => {
    const guides = []
    const seen = new Set()
    const collect = (start, size, list, vertical, crossStart, crossEnd) => {
        for (let p = 0; p < 3; p++) {
            let bit = POINT_BITS[p]
            let position = start + size * p / 2
            for (let i = 0; i < list.length; i++) {
                let target = list[i]
                if (!(target.mask & bit)) continue
                if (Math.abs(target.value - position) > tolerance) continue
                let key = `${vertical}:${Math.round(position * 8)}:${target.kind}`
                if (seen.has(key)) continue
                seen.add(key)
                guides.push({
                    vertical,
                    position,
                    from: Math.min(crossStart, target.from),
                    to: Math.max(crossEnd, target.to),
                    kind: target.kind,
                })
            }
        }
    }
    collect(rect.x, rect.width, targets.xs, true, rect.y, rect.y + rect.height)
    collect(rect.y, rect.height, targets.ys, false, rect.x, rect.x + rect.width)
    return guides
}
