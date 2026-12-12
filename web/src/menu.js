// Replaces a native <select> with a terminal-style menu: a button showing the current value and a
// list where the highlighted option gets a green `>`. The <select> stays as the source of truth,
// so choosing an option updates it and fires the same input/change events.

const menus = []

export function terminalMenu(select) {
    const wrap = document.createElement('div')
    wrap.className = 'menu'
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'menu-button'
    button.id = `${select.id}-button`
    button.setAttribute('aria-haspopup', 'listbox')
    button.setAttribute('aria-expanded', 'false')
    const list = document.createElement('ul')
    list.className = 'menu-list'
    list.id = `${select.id}-list`
    list.setAttribute('role', 'listbox')
    list.tabIndex = -1
    list.hidden = true
    button.setAttribute('aria-controls', list.id)

    const label = document.querySelector(`label[for="${select.id}"]`)
    if (label) {
        label.htmlFor = button.id
        label.id ||= `${select.id}-label`
        list.setAttribute('aria-labelledby', label.id)
    }

    const items = [...select.options].map((option, i) => {
        const item = document.createElement('li')
        item.id = `${select.id}-option-${i}`
        item.setAttribute('role', 'option')
        item.textContent = option.textContent
        item.addEventListener('mousemove', () => highlight(i))
        item.addEventListener('click', () => choose(i))
        list.append(item)
        return item
    })

    let active = select.selectedIndex

    function sync() {
        button.textContent = select.options[select.selectedIndex].textContent
        items.forEach((item, i) => item.setAttribute('aria-selected', String(i === select.selectedIndex)))
    }

    function highlight(i) {
        active = (i + items.length) % items.length
        items.forEach((item, j) => item.classList.toggle('is-active', j === active))
        list.setAttribute('aria-activedescendant', items[active].id)
        items[active].scrollIntoView({ block: 'nearest' })
    }

    function open() {
        for (const menu of menus) if (menu !== api) menu.close()
        list.hidden = false
        button.setAttribute('aria-expanded', 'true')
        // open upwards when there isn't room below inside the scrolling column
        wrap.classList.remove('opens-up')
        const bounds = (wrap.closest('.side') ?? document.body).getBoundingClientRect()
        if (list.getBoundingClientRect().bottom > Math.min(bounds.bottom, innerHeight)) wrap.classList.add('opens-up')
        highlight(select.selectedIndex)
        list.focus()
    }

    function close({ focusButton = false } = {}) {
        if (list.hidden) return
        list.hidden = true
        button.setAttribute('aria-expanded', 'false')
        if (focusButton) button.focus()
    }

    function choose(i) {
        if (select.selectedIndex !== i) {
            select.selectedIndex = i
            select.dispatchEvent(new Event('input', { bubbles: true }))
            select.dispatchEvent(new Event('change', { bubbles: true }))
        }
        sync()
        close({ focusButton: true })
    }

    button.addEventListener('click', () => (list.hidden ? open() : close()))
    button.addEventListener('keydown', (e) => {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault()
            open()
        }
    })
    list.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') highlight(active + 1)
        else if (e.key === 'ArrowUp') highlight(active - 1)
        else if (e.key === 'Home') highlight(0)
        else if (e.key === 'End') highlight(items.length - 1)
        else if (e.key === 'Enter' || e.key === ' ') choose(active)
        else if (e.key === 'Escape') close({ focusButton: true })
        else if (e.key === 'Tab') return close()
        else if (e.key.length === 1) {
            // jump to the next option starting with the typed letter
            const start = items.findIndex((item, j) => j > active && item.textContent.toLowerCase().startsWith(e.key.toLowerCase()))
            const index = start !== -1 ? start : items.findIndex((item) => item.textContent.toLowerCase().startsWith(e.key.toLowerCase()))
            if (index !== -1) highlight(index)
            else return
        } else return
        e.preventDefault()
    })
    list.addEventListener('focusout', (e) => { if (!wrap.contains(e.relatedTarget)) close() })

    select.hidden = true
    select.tabIndex = -1
    select.after(wrap)
    wrap.append(button, list)
    sync()

    const api = { close }
    menus.push(api)
    return api
}

document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.menu')) for (const menu of menus) menu.close()
})
