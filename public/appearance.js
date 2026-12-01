;(() => {
    let mode
    try {
        mode = JSON.parse(localStorage.getItem('bus-coming-user-v1'))?.appearance
    } catch {
        /* Use the device preference when storage is unavailable. */
    }
    document.documentElement.dataset.theme =
        mode === 'light' || mode === 'dark'
            ? mode
            : matchMedia('(prefers-color-scheme: dark)').matches
              ? 'dark'
              : 'light'
})()
