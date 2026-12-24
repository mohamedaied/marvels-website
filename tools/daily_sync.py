#!/usr/bin/env python3
"""سحب يومي لداشبورد بيرفورمانس الإعلانات.

  python3 daily_sync.py meta [--days 7]
      يسحب Meta (على مستوى الإعلان، يوم بيوم) بالتوكن المتحفوظ في الشيت ويرفعه.
  python3 daily_sync.py push --tiktok r1.json r2.json ... [--tiktok-names auth.json] --google g.json --snap s.json
      يرفع ملفات التقارير اللي اتسحبت من الكونيكتورز (TikTok for Business / Windsor.ai).

المفتاح من متغير البيئة MV_KEY (كلمة سر صاحب الداشبورد).
"""
import json, os, sys, time, urllib.request, urllib.parse, datetime, argparse

URL = os.environ.get('MV_URL', 'https://script.google.com/macros/s/AKfycbzDJVE1csJLHIGLEvrmm5odC2FeywoqQus_bX--sUVfJPuZp1k9cjSQs1iu4zrX83dV/exec')
KEY = os.environ.get('MV_KEY', '')
GRAPH = 'https://graph.facebook.com/v21.0/'
NOW = int(time.time() * 1000)


def call(body, timeout=300):
    body = dict(body, key=KEY)
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={'Content-Type': 'text/plain'})
    for i in range(3):
        try:
            return json.loads(urllib.request.urlopen(req, timeout=timeout).read())
        except Exception as e:
            if i == 2: raise
            time.sleep(5)


def load():
    t = datetime.date.today()
    j = call({'action': 'ads_load', 'from': str(t), 'to': str(t)})
    if not j.get('ok'): sys.exit('ads_load failed: %s' % j)
    return j


def push(rows, done=False, errors=None):
    m = {}
    for r in rows:
        if r['id'] in m:
            for k in ('spend', 'messages', 'leads', 'orders', 'revenue'): m[r['id']][k] += r[k]
        else: m[r['id']] = r
    rows = list(m.values())
    for i in range(0, len(rows), 1500):
        last = i + 1500 >= len(rows)
        r = call({'action': 'ads_bulk', 'rows': rows[i:i + 1500], 'done': bool(done and last), 'total': len(rows), 'errors': errors or []})
        if not r.get('ok'): sys.exit('ads_bulk failed: %s' % r)
    if done and not rows:
        call({'action': 'ads_bulk', 'rows': [], 'done': True, 'total': 0, 'errors': errors or []})
    return len(rows)


def pick(o, ks):
    for k in ks:
        if o.get(k): return o[k]
    return 0


def meta(days):
    j = load(); tok = j.get('metaToken')
    if not tok: sys.exit('no Meta token saved in the sheet')
    t = datetime.date.today(); since = t - datetime.timedelta(days=days - 1)
    rows, errors = [], []
    for a in j['accounts']:
        if a.get('platform') != 'meta' or a.get('active') == 'no' or not a.get('adAccountId'): continue
        act = a['adAccountId'] if a['adAccountId'].startswith('act_') else 'act_' + a['adAccountId']
        q = {'level': 'ad', 'time_increment': 1, 'limit': 250, 'fields': 'campaign_name,adset_name,ad_name,ad_id,spend,actions,action_values',
             'time_range': json.dumps({'since': str(since), 'until': str(t)}), 'access_token': tok}
        url = GRAPH + act + '/insights?' + urllib.parse.urlencode(q)
        n = 0
        while url and n < 80:
            n += 1
            try: d = json.loads(urllib.request.urlopen(url, timeout=120).read())
            except urllib.error.HTTPError as e: d = json.loads(e.read() or b'{}')
            if d.get('error'):
                errors.append('%s: %s' % (a['name'], d['error'].get('message'))); break
            for x in d.get('data', []):
                c = {y['action_type']: float(y['value']) for y in x.get('actions', [])}
                v = {y['action_type']: float(y['value']) for y in x.get('action_values', [])}
                rows.append({'id': 'm_%s_%s' % (x['date_start'], x['ad_id']), 'date': x['date_start'], 'platform': 'meta', 'accountId': a['id'],
                             'campaign': x.get('campaign_name', ''), 'adset': x.get('adset_name', ''), 'ad': x.get('ad_name', ''), 'spend': float(x.get('spend') or 0),
                             'messages': pick(c, ['onsite_conversion.messaging_conversation_started_7d', 'onsite_conversion.total_messaging_connection']),
                             'leads': pick(c, ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead']),
                             'orders': pick(c, ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_web_purchase']),
                             'revenue': pick(v, ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase']), 'source': 'meta', 'updated': NOW})
            url = (d.get('paging') or {}).get('next')
    n = push(rows, done=True, errors=errors)
    print('meta rows', n, 'errors', errors)


def rd(p):
    d = json.load(open(p))
    if isinstance(d, dict): d = d.get('data', d)
    if isinstance(d, dict): d = d.get('list', [])
    return d


def ensure(accs, platform, ext_id, name, client='', typ='service'):
    for a in accs:
        if a.get('platform') == platform and str(a.get('adAccountId')) == str(ext_id): return a
    i = {'tiktok': 't-', 'snap': 's-', 'google': 'g-'}[platform] + str(ext_id)[-10:].replace('-', '')
    v = {'name': name, 'client': client, 'platform': platform, 'type': typ, 'adAccountId': str(ext_id), 'currency': 'SAR', 'active': 'yes', 'created': NOW, 'backfilled': 'yes'}
    call({'action': 'set', 'col': 'adsAccounts', 'id': i, 'data': v})
    a = dict(v, id=i); accs.append(a); print('new account', i, name); return a


def push_platforms(a):
    j = load(); accs = j['accounts']; rows = []
    names = {}
    if a.tiktok_names:
        for x in rd(a.tiktok_names): names[str(x.get('advertiser_id'))] = x.get('advertiser_name', '')
    for p in a.tiktok or []:
        for x in rd(p):
            m, dm = x['metrics'], x['dimensions']
            sp, cv = float(m.get('spend') or 0), float(m.get('conversion') or 0)
            if sp <= 0 and cv <= 0: continue
            acc = ensure(accs, 'tiktok', m['advertiser_id'], (names.get(m['advertiser_id']) or 'TikTok ' + m['advertiser_id']) + ' — TikTok')
            ecom = acc.get('type') == 'ecom'
            rows.append({'id': 't_%s_%s' % (dm['stat_time_day'][:10], dm['ad_id']), 'date': dm['stat_time_day'][:10], 'platform': 'tiktok', 'accountId': acc['id'],
                         'campaign': m.get('campaign_name', ''), 'adset': m.get('adgroup_name', ''), 'ad': m.get('ad_name', ''), 'spend': sp, 'messages': 0,
                         'leads': 0 if ecom else cv, 'orders': cv if ecom else 0, 'revenue': 0, 'source': 'tiktok', 'updated': NOW})
    if a.google:
        for x in rd(a.google):
            acc = ensure(accs, 'google', x.get('account_id') or '134-977-1500', 'Google Ads ' + str(x.get('account_id') or ''))
            if not (x.get('spend') or x.get('conversions')): continue
            rows.append({'id': 'g_%s_%s' % (x['date'], x['ad_id']), 'date': x['date'], 'platform': 'google', 'accountId': acc['id'], 'campaign': x.get('campaign_name') or '',
                         'adset': x.get('ad_group_name') or '', 'ad': (x.get('ad_name') or '')[:150], 'spend': float(x.get('spend') or 0), 'messages': 0,
                         'leads': round(float(x.get('conversions') or 0), 2), 'orders': 0, 'revenue': 0, 'source': 'google', 'updated': NOW})
    if a.snap:
        for x in rd(a.snap):
            l = float(x.get('native_leads') or 0) + float(x.get('conversion_sign_ups') or 0)
            if not (x.get('spend') or l): continue
            acc = ensure(accs, 'snap', x.get('account_id') or '7d288578-0e00-4179-b766-bd572c4af28e', 'Snapchat ' + str(x.get('account_id') or ''))
            rows.append({'id': 's_%s_%s' % (x['date'], x['ad_id']), 'date': x['date'], 'platform': 'snap', 'accountId': acc['id'], 'campaign': x.get('campaign') or '',
                         'adset': x.get('ad_squad_name') or '', 'ad': x.get('ad_name') or '', 'spend': float(x.get('spend') or 0), 'messages': 0, 'leads': l,
                         'orders': 0, 'revenue': 0, 'source': 'snap', 'updated': NOW})
    n = push(rows)
    by = {}
    for r in rows: by[r['platform']] = by.get(r['platform'], 0) + r['spend']
    print('pushed', n, {k: round(v) for k, v in by.items()})


if __name__ == '__main__':
    if not KEY: sys.exit('set MV_KEY')
    ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest='cmd', required=True)
    m = sp.add_parser('meta'); m.add_argument('--days', type=int, default=7)
    p = sp.add_parser('push'); p.add_argument('--tiktok', nargs='*'); p.add_argument('--tiktok-names'); p.add_argument('--google'); p.add_argument('--snap')
    a = ap.parse_args()
    meta(a.days) if a.cmd == 'meta' else push_platforms(a)
