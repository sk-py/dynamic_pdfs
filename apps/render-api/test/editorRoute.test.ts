// @vitest-environment happy-dom
import {expect,it,vi} from 'vitest';
import {navigate,readRoute,subscribeRoute} from '../../editor/src/editorRoute';

it('restores saved template IDs from the iframe URL and keeps unrelated launch parameters',()=>{
  window.history.replaceState(null,'','/embed?theme=light');
  const listener=vi.fn();
  const stop=subscribeRoute(listener);
  navigate('new');
  const length=window.history.length;
  navigate('template','company/A & B',true);
  expect(window.history.length).toBe(length);
  expect(readRoute(window.location.search)).toEqual({screen:'template',templateId:'company/A & B'});
  expect(new URL(window.location.href).searchParams.get('theme')).toBe('light');
  navigate('library');
  expect(window.location.search).toBe('?theme=light');
  expect(listener).toHaveBeenCalledTimes(3);
  stop();
});
