import { render, screen } from '@testing-library/react'

import { SummaryList } from './SummaryList'

describe('SummaryList', () => {
  it('renders one row per item in order', () => {
    render(
      <SummaryList
        items={[
          { label: 'You send', value: '-20 USDC', tone: 'negative' },
          { label: 'Network fee', value: '0.000005 SOL' },
          { label: 'Approval', value: 'Unlimited', tone: 'warning' },
        ]}
      />
    )
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.textContent)).toEqual([
      'You send-20 USDC',
      'Network fee0.000005 SOL',
      'ApprovalUnlimited',
    ])
  })
})
