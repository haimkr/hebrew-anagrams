// Before the counter: writes what failed into the address of this page, because the address is all that the counter reads. Only short names of our own pass.
{
    const said = location.hash.slice(1);
    history.replaceState(null, '', /^[a-z0-9-]{1,40}(\/[a-z0-9-]{1,40}){2}$/.test(said) ? `tour-failed/${said}` : 'tour-failed/other');
}
