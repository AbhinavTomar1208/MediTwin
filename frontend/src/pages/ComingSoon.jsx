function ComingSoon({ title }) {
    return (
        <div>
            <div className="page-header">
                <div>
                    <h1>{title}</h1>
                    <p>
                        MediTwin Hospital Management
                    </p>
                </div>
            </div>

            <div className="stat-card">
                <h2>{title}</h2>

                <p className="stat-subtitle">
                    This module will be connected to
                    the hospital database next.
                </p>
            </div>
        </div>
    );
}

export default ComingSoon;