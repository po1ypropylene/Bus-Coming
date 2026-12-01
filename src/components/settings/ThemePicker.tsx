import { SunMoon } from 'lucide-react'
import { useApp } from '../../app/AppContext'
import { APPEARANCES } from '../../types/transit'
export function ThemePicker() {
    const { user, updateUser, t } = useApp()
    return (
        <fieldset className="theme-picker">
            <legend>
                <SunMoon size={20} /> {t.appearance}
            </legend>
            <div className="appearance-options">
                {APPEARANCES.map((appearance) => (
                    <label key={appearance}>
                        <input
                            type="radio"
                            name="appearance"
                            checked={(user.appearance ?? 'auto') === appearance}
                            onChange={() => updateUser({ ...user, appearance })}
                        />
                        {t.appearances[appearance]}
                    </label>
                ))}
            </div>
        </fieldset>
    )
}
