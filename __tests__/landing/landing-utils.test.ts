import { prefersReducedMotion, scrollToLandingSection } from '@/components/landing/landing-utils'

type MatchMediaLike = ((query: string) => { matches: boolean }) & { __rawMatches?: boolean }

function installMatchMedia(matches: boolean): void {
  const matchMedia = ((query: string) => ({ matches: query.includes('prefers-reduced-motion') && matches })) as MatchMediaLike
  Object.defineProperty(window, 'matchMedia', { value: matchMedia, configurable: true, writable: true })
}

describe('scrollToLandingSection', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    document.body.innerHTML = '<section id="compare"></section>'
  })

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', { value: originalMatchMedia, configurable: true, writable: true })
  })

  it('uses instant scrolling when prefers-reduced-motion: reduce is requested', () => {
    installMatchMedia(true)
    const target = document.getElementById('compare') as HTMLElement
    const spy = jest.fn()
    target.scrollIntoView = spy as unknown as typeof HTMLElement.prototype.scrollIntoView

    expect(prefersReducedMotion()).toBe(true)
    scrollToLandingSection('compare')

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })

  it('keeps smooth scrolling when no reduced motion is requested', () => {
    installMatchMedia(false)
    const target = document.getElementById('compare') as HTMLElement
    const spy = jest.fn()
    target.scrollIntoView = spy as unknown as typeof HTMLElement.prototype.scrollIntoView

    expect(prefersReducedMotion()).toBe(false)
    scrollToLandingSection('compare')

    expect(spy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })

  it('falls back to smooth scrolling when matchMedia is unavailable', () => {
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true, writable: true })
    const target = document.getElementById('compare') as HTMLElement
    const spy = jest.fn()
    target.scrollIntoView = spy as unknown as typeof HTMLElement.prototype.scrollIntoView

    expect(prefersReducedMotion()).toBe(false)
    scrollToLandingSection('compare')

    expect(spy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })

  it('ignores unknown sections and environments without scrollIntoView', () => {
    expect(() => scrollToLandingSection('missing-section')).not.toThrow()
    const target = document.getElementById('compare') as HTMLElement
    target.scrollIntoView = undefined as unknown as typeof HTMLElement.prototype.scrollIntoView
    expect(() => scrollToLandingSection('compare')).not.toThrow()
  })
})
