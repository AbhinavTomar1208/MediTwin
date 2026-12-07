import { Link } from "react-router-dom";

const services = [
    { number: "01", title: "Hospital command center", text: "One calm view for patients, people, beds, inventory and finance." },
    { number: "02", title: "Predictive digital twin", text: "Forecast demand before pressure arrives across five operational models." },
    { number: "03", title: "Clinical intelligence", text: "Turn live hospital data into decisions your teams can act on." }
];

function Home() {
    return (
        <main className="public-page">
            <nav className="public-nav">
                <Link className="public-brand" to="/">Medi<span>Twin</span></Link>
                <div className="public-nav-links">
                    <a href="#services">Services</a>
                    <a href="#support">Support</a>
                    <Link to="/login" className="public-login">Sign in</Link>
                    <Link to="/signup" className="public-cta">Create workspace</Link>
                </div>
            </nav>

            <section className="public-hero">
                <div className="hero-copy">
                    <p className="eyebrow">HOSPITAL INTELLIGENCE / 2026</p>
                    <h1>The hospital,<br /><em>seen clearly.</em></h1>
                    <p className="hero-lede">MediTwin connects your operations, clinical teams and predictive models in one living view of care.</p>
                    <div className="hero-actions">
                        <Link className="public-cta" to="/signup">Start your workspace <span>↗</span></Link>
                        <a className="text-link" href="#services">Explore the platform <span>↓</span></a>
                    </div>
                </div>
                <div className="hero-visual" aria-label="MediTwin hospital intelligence overview">
                    <div className="orbital-ring ring-one" />
                    <div className="orbital-ring ring-two" />
                    <div className="hero-core"><span>MT</span><small>LIVE TWIN</small></div>
                    <div className="signal signal-one"><strong>94.8%</strong><span>capacity clarity</span></div>
                    <div className="signal signal-two"><strong>5</strong><span>prediction models</span></div>
                    <div className="signal signal-three"><strong>24/7</strong><span>operational pulse</span></div>
                </div>
            </section>

            <section className="proof-strip">
                <div><strong>12+</strong><span>hospital systems ready</span></div>
                <div><strong>50k</strong><span>records organized</span></div>
                <div><strong>5</strong><span>predictive models</span></div>
                <div><strong>1</strong><span>shared source of truth</span></div>
            </section>

            <section className="public-section" id="services">
                <div className="section-intro"><p className="eyebrow">WHAT MEDI TWIN DOES</p><h2>Less searching.<br /><em>More seeing.</em></h2></div>
                <div className="service-list">{services.map((service) => <article className="service-item" key={service.number}><span>{service.number}</span><div><h3>{service.title}</h3><p>{service.text}</p></div><b>↗</b></article>)}</div>
            </section>

            <section className="support-band" id="support">
                <div><p className="eyebrow">HUMAN SUPPORT, ALWAYS</p><h2>Need a hand with<br /><em>your next decision?</em></h2></div>
                <div><p>Talk to the MediTwin support team about onboarding, integrations or making your hospital workspace your own.</p><a className="support-link" href="mailto:support@meditwin.health">support@meditwin.health <span>↗</span></a></div>
            </section>
            <footer className="public-footer"><span>MediTwin / Hospital intelligence</span><span>Built for better care operations.</span></footer>
        </main>
    );
}

export default Home;
