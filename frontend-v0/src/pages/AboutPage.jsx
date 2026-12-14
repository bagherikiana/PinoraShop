import Mascot from '../components/common/Mascot'
import SectionHeading from '../components/common/SectionHeading'
import { useStore } from '../context/StoreContext'

export default function AboutPage() {
  const { aboutParagraphs } = useStore()

  return (
    <div className="page container">
      <div className="about-grid">
        <div className="about-grid__visual">
          <Mascot context="about" size="md" />
        </div>
        <div className="about-grid__content">
          <SectionHeading
            eyebrow="دربارهٔ پینورا"
            title="زیبایی، امضای شماست"
          />
          {aboutParagraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
          <p className="about-grid__slogan">زیبایی امضای توست</p>
        </div>
      </div>
    </div>
  )
}
