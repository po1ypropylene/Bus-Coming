import { GlassSegmented } from '@zakisheriff/liquid-glass'
import { useApp } from '../../app/AppContext'
import { PROVIDERS } from '../../types/transit'

export function OperatorFilter() {
    const { operator, setOperator, setLimit, t, tc } = useApp()
    const options = ['all', ...PROVIDERS]
    const labels = [
        t.all,
        tc ? '九巴/龍運' : 'KMB/LWB',
        tc ? '城巴' : 'Citybus',
        tc ? '嶼巴' : 'NLB',
    ]
    return (
        <div className="operator-tabs">
            <GlassSegmented
                aria-label={t.allOperators}
                options={labels}
                value={options.indexOf(operator)}
                onChange={(index) => {
                    setOperator(options[index])
                    setLimit(40)
                }}
            />
        </div>
    )
}
