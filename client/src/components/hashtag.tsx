import { useLocation } from "wouter"

export function HashTag({ name, plain = false, className = "" }: { name: string; plain?: boolean; className?: string }) {
    const [, setLocation] = useLocation()
    const inner = (
        <div className="flex min-w-0 gap-0.5">
            <div className="shrink-0 text-sm italic opacity-70">#</div>
            <div className="min-w-0 truncate text-sm opacity-70">
                {name}
            </div>
        </div>
    )
    if (plain) {
        return <span className={`max-w-full min-w-0 text-base t-secondary text-pretty ${className}`}>{inner}</span>
    }
    return (
        <button onClick={(e) => { e.preventDefault(); setLocation(`/hashtag/${name}`) }}
            className={`max-w-full min-w-0 text-base t-secondary hover:text-theme text-pretty ${className}`}>
            {inner}
        </button>
    )
}
