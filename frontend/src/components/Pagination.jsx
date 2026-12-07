function Pagination({ page, pageCount, onChange }) {
    if (pageCount <= 1) return null;
    return <div className="pagination" aria-label="Pagination">
        <span>Showing page {page} of {pageCount}</span>
        <div><button type="button" onClick={() => onChange(page - 1)} disabled={page === 1}>←</button>{Array.from({ length: pageCount }, (_, index) => index + 1).slice(Math.max(0, page - 3), Math.min(pageCount, page + 2)).map((item) => <button type="button" className={item === page ? "current" : ""} key={item} onClick={() => onChange(item)}>{item}</button>)}<button type="button" onClick={() => onChange(page + 1)} disabled={page === pageCount}>→</button></div>
    </div>;
}

export default Pagination;
