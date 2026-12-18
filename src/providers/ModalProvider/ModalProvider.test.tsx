import { act, fireEvent, render, screen } from '@testing-library/react'

import { Modal } from '@/shared/ui/Modal'

import { ModalProvider } from './ModalProvider'
import { useModal } from './useModal'

type TestModalProps = {
  title: string
  onClose: () => void
}

const TestModal = (props: TestModalProps) => {
  const { title, onClose } = props
  return (
    <Modal onClose={onClose} title={title}>
      <p>{title} body</p>
    </Modal>
  )
}

const Controls = () => {
  const { openModal, closeModal } = useModal()
  return (
    <>
      <button
        onClick={() => openModal(TestModal, { title: 'first' })}
        type="button"
      >
        open first
      </button>
      <button
        onClick={() => openModal(TestModal, { title: 'second' })}
        type="button"
      >
        open second
      </button>
      <button
        onClick={() => openModal(TestModal, { title: 'x' })}
        type="button"
      >
        open x
      </button>
      <button onClick={closeModal} type="button">
        close
      </button>
    </>
  )
}

const renderProvider = () =>
  render(
    <ModalProvider>
      <Controls />
    </ModalProvider>
  )

const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name, hidden: true }))
}

const open = (title: string) => press(`open ${title}`)

describe('ModalProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the opened component as a bottom sheet with its title', () => {
    renderProvider()
    open('x')
    const dialog = screen.getByRole('dialog', { name: 'x' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAttribute('data-placement', 'bottom')
    expect(screen.getByRole('heading', { name: 'x' })).toBeInTheDocument()
    expect(screen.getByText('x body')).toBeInTheDocument()
  })

  it('closes on Escape after the 220 ms exit', () => {
    renderProvider()
    open('x')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'closing')
    act(() => {
      vi.advanceTimersByTime(219)
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes on an overlay click after the 220 ms exit', () => {
    renderProvider()
    open('x')
    fireEvent.click(screen.getByText('x body'))
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'open')
    const overlay = screen.getByRole('dialog').parentElement as HTMLElement
    fireEvent.click(overlay)
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('replaces the open modal when a second one opens', () => {
    renderProvider()
    open('first')
    open('second')
    expect(
      screen.queryByRole('dialog', { name: 'first' })
    ).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'second' })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('keeps a modal opened during the exit of the previous one', () => {
    renderProvider()
    open('first')
    press('close')
    open('second')
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(screen.getByRole('dialog', { name: 'second' })).toBeInTheDocument()
  })
})
