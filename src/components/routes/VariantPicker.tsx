import { GlassMenu } from '@zakisheriff/liquid-glass'
import { ChevronsUpDown } from 'lucide-react'
import { useId, type KeyboardEvent } from 'react'
import { useApp } from '../../app/AppContext'
import type { useRouteVariants } from '../../hooks/useRouteVariants'

export function VariantPicker({ state }: { state: ReturnType<typeof useRouteVariants> }) {
    const { t, lang, variantError } = useApp()
    const id = useId()
    if (state.options.length < 2) return null
    const choices = [
        { id: null, label: t.variantAutomatic },
        { id: 'operator', label: t.variantOperatorList },
        ...state.options.map(({ variant, entries }) => ({
            id: variant.id,
            label:
                entries[0].stop.name[lang] +
                ' → ' +
                entries.at(-1)!.stop.name[lang] +
                ' · ' +
                variant.name[lang],
        })),
    ]
    const current = choices.find((choice) => choice.id === state.manual)
    function moveFocus(event: KeyboardEvent<HTMLElement>) {
        const items = [
            ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
        ]
        const index = items.indexOf(event.target as HTMLButtonElement)
        if (index < 0) return
        const positions: Record<string, number> = {
            ArrowDown: index + 1,
            ArrowUp: index - 1,
            Home: 0,
            End: items.length - 1,
        }
        const next = positions[event.key]
        if (next === undefined) return
        event.preventDefault()
        items[(next + items.length) % items.length].focus()
    }
    return (
        <section
            id={id}
            className="variant-picker"
            aria-label={t.routeVariant}
            onKeyDown={moveFocus}
        >
            <strong>{t.routeVariant}</strong>
            {/* Let long menus scroll vertically instead of treating a swipe as drag selection. */}
            <div className="variant-menu" onTouchMoveCapture={(event) => event.stopPropagation()}>
                <GlassMenu
                    aria-label={t.routeVariant}
                    width={0}
                    icon={
                        <>
                            <span>{current?.label}</span>
                            <ChevronsUpDown size={18} />
                        </>
                    }
                    items={choices.map((choice) => ({
                        label: choice.label,
                        checked: choice.id === state.manual,
                        onSelect: () => {
                            state.setManual(choice.id)
                            document
                                .getElementById(id)
                                ?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')
                                ?.focus({ preventScroll: true })
                        },
                    }))}
                />
            </div>
            {state.selected && (
                <p className="variant-name" role="status">
                    {state.selected.variant.name[lang]}
                </p>
            )}
            {state.next !== null && (
                <p>
                    {t.variantNext}:{' '}
                    {new Date(state.next).toLocaleString(lang === 'tc' ? 'zh-HK' : 'en-GB', {
                        timeZone: 'Asia/Hong_Kong',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                    })}
                </p>
            )}
            <p className="footnote">{t.variantScheduleHint}</p>
            {variantError && (
                <p className="error-text" role="status">
                    {t.variantLoadError}
                </p>
            )}
        </section>
    )
}
