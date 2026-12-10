import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import PrivacyPage from './PrivacyPage'

describe('Privacy page', () => {
  it('explains optional face search: consent, selfie not stored, AWS Mumbai, deletion and removal', () => {
    render(<PrivacyPage />)
    expect(screen.getByRole('heading', { name: 'Face search (optional)' })).toBeInTheDocument()
    const text = document.body.textContent ?? ''
    expect(text).toMatch(/only at events where the studio has switched it on/)
    expect(text).toMatch(/your choice/)
    expect(text).toMatch(/sent once, for that search/)
    expect(text).toMatch(/Our server does not save it or log it/)
    expect(text).toMatch(/stays only on your own phone/)
    expect(text).toMatch(/gallery private/)
    expect(text).toMatch(/Amazon Web Services \(AWS\) in Mumbai, India/)
    expect(text).toMatch(/Face templates are deleted when a photo is removed/)
    expect(text).toMatch(/30 days after the gallery's open period ends/)
    expect(text).toMatch(/ask us to remove your face data/)
  })

  it('explains the remembered match code, where it is kept and how it is deleted', () => {
    render(<PrivacyPage />)
    const text = document.body.textContent ?? ''
    expect(text).toMatch(/phone keeps a random match code, and our server keeps the same code linked to the faces that matched you/)
    expect(text).toMatch(/never your selfie/)
    expect(text).toMatch(/deleted when you tap Forget me or when the gallery's photos are deleted/)
  })

  it('no longer claims guests give nothing that identifies them, without the face-search exception', () => {
    render(<PrivacyPage />)
    expect(document.body.textContent).not.toMatch(/Nothing that identifies you\./)
    expect(document.body.textContent).toMatch(/Unless you choose the optional face search below/)
  })
})
